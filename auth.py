#!/usr/bin/env python3
"""
INITIUM Agent Hub authentication.
Supports legacy team API keys (X-API-Key) and Supabase Auth JWTs
(Authorization: Bearer <access_token>). New logins use Supabase Auth.
"""

import json
import secrets
import os
import requests
from datetime import datetime
from functools import wraps
from flask import request, jsonify

KEYS_FILE = os.path.join(os.path.dirname(__file__), "keys.json")
ADMIN_KEY_ENV = "INITIUM_ADMIN_KEY"

# Supabase Auth config (new)
SUPABASE_URL = (os.environ.get("SUPABASE_URL") or "").rstrip("/")
SUPABASE_ANON_KEY = os.environ.get("SUPABASE_ANON_KEY") or ""

# Default admin key from env or a random one (printed on first run)
ADMIN_KEY = os.environ.get(ADMIN_KEY_ENV)


def _load_keys():
    if os.path.exists(KEYS_FILE):
        with open(KEYS_FILE) as f:
            return json.load(f)
    return {"keys": {}, "created_at": datetime.utcnow().isoformat()}


def _save_keys(data):
    with open(KEYS_FILE, "w") as f:
        json.dump(data, f, indent=2)


def init_admin_key():
    """Ensure admin key exists. Print it on first run."""
    global ADMIN_KEY
    data = _load_keys()
    stored = data.get("admin_key")

    if ADMIN_KEY:
        # Env overrides everything
        if stored != ADMIN_KEY:
            data["admin_key"] = ADMIN_KEY
            _save_keys(data)
        return ADMIN_KEY

    if stored:
        ADMIN_KEY = stored
        return ADMIN_KEY

    # Generate fresh admin key
    ADMIN_KEY = "initium-admin-" + secrets.token_urlsafe(24)
    data["admin_key"] = ADMIN_KEY
    _save_keys(data)
    print(f"\n{'='*60}")
    print("INITIUM ADMIN KEY GENERATED")
    print(f"Key: {ADMIN_KEY}")
    print(f"Store this in your .env or export {ADMIN_KEY_ENV}=...")
    print(f"{'='*60}\n")
    return ADMIN_KEY


# ── Legacy team API keys ────────────────────────────────────────────────────

def create_team_key(name: str, created_by: str = "admin") -> dict:
    """Create a new team member API key."""
    data = _load_keys()
    key = "initium-" + secrets.token_urlsafe(24)
    entry = {
        "name": name,
        "key": key,
        "active": True,
        "created_by": created_by,
        "created_at": datetime.utcnow().isoformat(),
        "usage_count": 0,
        "last_used": None,
    }
    data["keys"][key] = entry
    _save_keys(data)
    return entry


def revoke_team_key(key: str) -> bool:
    """Revoke a team key."""
    data = _load_keys()
    if key in data["keys"]:
        data["keys"][key]["active"] = False
        _save_keys(data)
        return True
    return False


def delete_team_key(key: str) -> bool:
    """Permanently delete a team key."""
    data = _load_keys()
    if key in data["keys"]:
        del data["keys"][key]
        _save_keys(data)
        return True
    return False


def list_team_keys() -> list:
    """Return all team keys (for admin)."""
    data = _load_keys()
    return list(data["keys"].values())


def validate_key(key: str) -> dict:
    """Validate a team API key. Returns key entry or None."""
    if not key:
        return None
    data = _load_keys()
    entry = data["keys"].get(key)
    if entry and entry.get("active"):
        return entry
    return None


def record_usage(key: str):
    """Increment usage counter for a key."""
    data = _load_keys()
    if key in data["keys"]:
        data["keys"][key]["usage_count"] += 1
        data["keys"][key]["last_used"] = datetime.utcnow().isoformat()
        _save_keys(data)


# ── Supabase Auth helpers ───────────────────────────────────────────────────

def _supabase_auth_headers(token: str | None = None) -> dict:
    """Headers for Supabase Auth requests."""
    bearer = token if token else SUPABASE_ANON_KEY
    return {
        "apikey": SUPABASE_ANON_KEY,
        "Authorization": f"Bearer {bearer}",
        "Content-Type": "application/json",
    }


def agent_name_from_user(user: dict) -> str:
    """Extract a friendly agent name from Supabase user metadata."""
    meta = user.get("user_metadata") or {}
    name = meta.get("agent_name") or meta.get("name") or meta.get("full_name")
    if name:
        return name.strip()
    email = user.get("email", "")
    if email:
        return email.split("@")[0].replace(".", " ").replace("_", " ").title()
    return "Agent"


def verify_supabase_token(token: str) -> dict | None:
    """Verify a Supabase access token by calling /auth/v1/user."""
    if not SUPABASE_URL or not SUPABASE_ANON_KEY or not token:
        return None
    try:
        url = f"{SUPABASE_URL}/auth/v1/user"
        headers = {
            "apikey": SUPABASE_ANON_KEY,
            "Authorization": f"Bearer {token}",
        }
        r = requests.get(url, headers=headers, timeout=10)
        if r.status_code == 200:
            return r.json()
    except Exception as e:
        print(f"[Auth] Supabase verify failed: {e}")
    return None


def login_supabase(email: str, password: str) -> dict | None:
    """Sign in with Supabase email/password."""
    if not SUPABASE_URL or not SUPABASE_ANON_KEY:
        return None
    try:
        url = f"{SUPABASE_URL}/auth/v1/token?grant_type=password"
        payload = {"email": email, "password": password}
        r = requests.post(url, headers=_supabase_auth_headers(), json=payload, timeout=10)
        if r.status_code == 200:
            return r.json()
    except Exception as e:
        print(f"[Auth] Supabase login failed: {e}")
    return None


def refresh_supabase_token(refresh_token: str) -> dict | None:
    """Refresh a Supabase session."""
    if not SUPABASE_URL or not SUPABASE_ANON_KEY or not refresh_token:
        return None
    try:
        url = f"{SUPABASE_URL}/auth/v1/token?grant_type=refresh_token"
        payload = {"refresh_token": refresh_token}
        r = requests.post(url, headers=_supabase_auth_headers(), json=payload, timeout=10)
        if r.status_code == 200:
            return r.json()
    except Exception as e:
        print(f"[Auth] Supabase refresh failed: {e}")
    return None


def logout_supabase(token: str) -> bool:
    """Sign out a Supabase session server-side."""
    if not SUPABASE_URL or not SUPABASE_ANON_KEY or not token:
        return False
    try:
        url = f"{SUPABASE_URL}/auth/v1/logout"
        headers = {
            "apikey": SUPABASE_ANON_KEY,
            "Authorization": f"Bearer {token}",
        }
        r = requests.post(url, headers=headers, timeout=10)
        return r.status_code in (200, 204)
    except Exception as e:
        print(f"[Auth] Supabase logout failed: {e}")
    return False


# ── Flask decorators ────────────────────────────────────────────────────────

def require_api_key(f):
    """Decorator: require valid team API key or Supabase JWT."""
    @wraps(f)
    def decorated(*args, **kwargs):
        # 1) Try legacy X-API-Key
        legacy_key = request.headers.get("X-API-Key", "").strip()
        if legacy_key:
            entry = validate_key(legacy_key)
            if entry:
                request.api_key_entry = entry
                return f(*args, **kwargs)

        # 2) Try Supabase access token
        auth_header = request.headers.get("Authorization", "")
        if auth_header.startswith("Bearer "):
            token = auth_header[7:].strip()
            user = verify_supabase_token(token)
            if user:
                request.api_key_entry = {
                    "name": agent_name_from_user(user),
                    "email": user.get("email", ""),
                    "auth_type": "supabase",
                    "supabase_id": user.get("id", ""),
                }
                return f(*args, **kwargs)

        return jsonify({"error": "Invalid or missing authentication"}), 401
    return decorated


def require_admin_key(f):
    """Decorator: require admin key in X-Admin-Key header."""
    @wraps(f)
    def decorated(*args, **kwargs):
        key = request.headers.get("X-Admin-Key", "").strip()
        if key != ADMIN_KEY:
            return jsonify({"error": "Invalid or missing admin key"}), 403
        return f(*args, **kwargs)
    return decorated
