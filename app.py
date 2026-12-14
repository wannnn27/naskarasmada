"""Entry point WSGI dan ``python app.py``."""

from __future__ import annotations

import logging
import os
from typing import Any, cast

from flask import Flask, jsonify, render_template, request

from backend import *  # noqa: F401,F403 - WSGI public facade
from backend.config import PROJECT_ROOT
from backend.database import DATABASE_ERRORS


def _create_vercel_degraded_app() -> Flask:
    """Fallback WSGI fail-closed saat Vercel belum terkonfigurasi atau DB gagal."""

    fallback = Flask(
        __name__,
        template_folder=str(PROJECT_ROOT / "frontend" / "templates"),
        static_folder=str(PROJECT_ROOT / "frontend" / "static"),
    )
    cast(dict[str, Any], fallback.jinja_env.globals)["asset_url"] = (
        lambda filename: f"/static/{filename}"
    )
    message = (
        "Layanan sedang tidak tersedia karena konfigurasi server atau koneksi "
        "database belum siap. Hubungi administrator sistem."
    )

    @fallback.get("/healthz")
    def healthz_degraded():
        return (
            jsonify(
                {
                    "status": "degraded",
                    "checks": {"database": "error", "templates": "error"},
                }
            ),
            503,
        )

    @fallback.route("/", defaults={"_path": ""}, methods=["GET", "POST", "PUT", "PATCH", "DELETE"])
    @fallback.route("/<path:_path>", methods=["GET", "POST", "PUT", "PATCH", "DELETE"])
    def service_unavailable(_path: str):
        if request.path.startswith(("/api/", "/admin/api/")) or request.path == "/generate" or request.is_json:
            return jsonify({"error": message}), 503
        try:
            return render_template("shared/error.html", message=message, status=503), 503
        except Exception:
            return message, 503, {"Content-Type": "text/plain; charset=utf-8"}

    @fallback.after_request
    def degraded_headers(response):
        if request.endpoint != "static":
            response.headers["Cache-Control"] = "private, no-store, max-age=0"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["X-Robots-Tag"] = "noindex, nofollow"
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; base-uri 'self'; frame-ancestors 'none'; "
            "script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'"
        )
        return response

    return fallback


try:
    app = create_app()
    GURU = app.extensions["esurat_data"]["guru"]
    MURID = app.extensions["esurat_data"]["murid"]
    KODE_ARSIP = app.extensions["esurat_data"]["kode_arsip"]
    GURU_BY_NIP = app.extensions["esurat_data"]["guru_by_nip"]
    MURID_BY_NIS = app.extensions["esurat_data"]["murid_by_nis"]
    MURID_BY_NISN = app.extensions["esurat_data"]["murid_by_nisn"]
except (DataValidationError, RuntimeError, OSError, *DATABASE_ERRORS):
    if not os.getenv("VERCEL"):
        raise
    logging.getLogger(__name__).exception(
        "Gagal menginisialisasi aplikasi pada Vercel; melayani respons 503 fail-closed"
    )
    app = _create_vercel_degraded_app()
    GURU = []
    MURID = []
    KODE_ARSIP = []
    GURU_BY_NIP = {}
    MURID_BY_NIS = {}
    MURID_BY_NISN = {}


if __name__ == "__main__":
    run(app)
