import base64
import hashlib
import os
import secrets
import time
from contextlib import closing
from urllib.parse import urlencode
import httpx
from fastapi import HTTPException
from fastapi.responses import RedirectResponse
from . import store


def enabled():
    return all(
        os.getenv(k)
        for k in ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "STUDYWELL_ORIGIN"]
    )


def callback_url():
    return os.environ["STUDYWELL_ORIGIN"].rstrip("/") + "/api/google/callback"


def begin():
    if not enabled():
        raise HTTPException(503, "Google sign-in needs operator configuration.")
    state, verifier = secrets.token_urlsafe(32), secrets.token_urlsafe(64)
    challenge = (
        base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest())
        .decode()
        .rstrip("=")
    )
    params = {
        "client_id": os.environ["GOOGLE_CLIENT_ID"],
        "redirect_uri": callback_url(),
        "response_type": "code",
        "scope": "openid email profile",
        "state": state,
        "code_challenge": challenge,
        "code_challenge_method": "S256",
    }
    response = RedirectResponse(
        "https://accounts.google.com/o/oauth2/v2/auth?" + urlencode(params), 303
    )
    response.set_cookie(
        "sw_google",
        state + "." + verifier,
        max_age=600,
        httponly=True,
        secure=callback_url().startswith("https:"),
        samesite="lax",
        path="/api/google/callback",
    )
    return response


async def finish(request, session):
    cookie = request.cookies.get("sw_google", "").split(".")
    if (
        not enabled()
        or len(cookie) != 2
        or not secrets.compare_digest(cookie[0], request.query_params.get("state", ""))
        or not request.query_params.get("code")
    ):
        raise HTTPException(400, "Google sign-in expired or was cancelled.")
    async with httpx.AsyncClient(timeout=12) as client:
        token = await client.post(
            "https://oauth2.googleapis.com/token",
            data={
                "code": request.query_params["code"],
                "client_id": os.environ["GOOGLE_CLIENT_ID"],
                "client_secret": os.environ["GOOGLE_CLIENT_SECRET"],
                "redirect_uri": callback_url(),
                "grant_type": "authorization_code",
                "code_verifier": cookie[1],
            },
        )
        if token.status_code != 200:
            raise HTTPException(401, "Google did not accept this sign-in.")
        info = await client.get(
            "https://openidconnect.googleapis.com/v1/userinfo",
            headers={"Authorization": "Bearer " + token.json()["access_token"]},
        )
        if info.status_code != 200:
            raise HTTPException(401, "Google identity could not be verified.")
        user = info.json()
    if (
        user.get("email_verified") is not True
        or not user.get("sub")
        or not user.get("email")
    ):
        raise HTTPException(401, "A verified Google account is required.")
    with closing(store.connect()) as db, db:
        db.execute("BEGIN IMMEDIATE")
        row = db.execute(
            "SELECT owner FROM google_accounts WHERE subject=?", (user["sub"],)
        ).fetchone()
        if row:
            who = row[0]
        else:
            email = user["email"].lower()
            if db.execute("SELECT 1 FROM users WHERE email=?", (email,)).fetchone():
                raise HTTPException(
                    409,
                    "This email already has an account. Sign in with your existing password.",
                )
            who = store.uid()
            db.execute(
                "INSERT INTO users VALUES(?,?,?,?,?)",
                (who, user.get("name", email)[:60], email, None, int(time.time())),
            )
            db.execute("INSERT INTO google_accounts VALUES(?,?)", (user["sub"], who))
        response = session(db, request, who)
        response.status_code = 303
        response.headers["Location"] = "/"
        response.delete_cookie("sw_google", path="/api/google/callback")
        return response
