"""Development entry point for the FastAPI application.

Run from the ``backend`` directory:

    python run.py

For production use:
    uvicorn main:app --no-proxy-headers --host 0.0.0.0 --port 8000
"""

import uvicorn

if __name__ == "__main__":
    uvicorn.run(
        "main:app",
        host="127.0.0.1",
        port=8000,
        reload=True,
        proxy_headers=False,
    )
