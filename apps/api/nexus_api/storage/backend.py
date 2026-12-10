from __future__ import annotations

import os
from typing import Any, Protocol


class StorageBackend(Protocol):
    def put(self, key: str, data: bytes, content_type: str | None = None) -> str: ...
    def get(self, key: str) -> bytes: ...
    def delete(self, key: str) -> None: ...
    def signed_url(self, key: str, expires: int = 3600) -> str: ...


class LocalBackend:
    def __init__(self, root: str) -> None:
        self.root = root
        os.makedirs(root, exist_ok=True)

    def _path(self, key: str) -> str:
        return os.path.join(self.root, key)

    def put(self, key: str, data: bytes, content_type: str | None = None) -> str:
        if ".." in key or key.startswith("/") or key.startswith("\\"):
            raise ValueError("invalid storage key")
        p = self._path(key)
        os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p, "wb") as f:
            f.write(data)
        return key

    def get(self, key: str) -> bytes:
        if ".." in key or key.startswith("/") or key.startswith("\\"):
            raise ValueError("invalid storage key")
        with open(self._path(key), "rb") as f:
            return f.read()

    def delete(self, key: str) -> None:
        try:
            os.remove(self._path(key))
        except FileNotFoundError:
            pass

    def signed_url(self, key: str, expires: int = 3600) -> str:
        return f"file://{self._path(key)}"


class S3Backend:
    def __init__(self, bucket: str, prefix: str = "") -> None:
        import boto3

        self.bucket = bucket
        self.prefix = prefix
        self._client = boto3.client("s3")

    def _key(self, key: str) -> str:
        return f"{self.prefix}{key}" if self.prefix else key

    def put(self, key: str, data: bytes, content_type: str | None = None) -> str:
        extra = {"ContentType": content_type} if content_type else {}
        self._client.put_object(Bucket=self.bucket, Key=self._key(key), Body=data, **extra)
        return key

    def get(self, key: str) -> bytes:
        obj = self._client.get_object(Bucket=self.bucket, Key=self._key(key))
        return obj["Body"].read()

    def delete(self, key: str) -> None:
        self._client.delete_object(Bucket=self.bucket, Key=self._key(key))

    def signed_url(self, key: str, expires: int = 3600) -> str:
        return self._client.generate_presigned_url(
            "get_object",
            Params={"Bucket": self.bucket, "Key": self._key(key)},
            ExpiresIn=expires,
        )


def get_storage_backend() -> StorageBackend:
    backend = os.environ.get("NEXUS_STORAGE_BACKEND", "local")
    if backend == "s3":
        return S3Backend(os.environ["NEXUS_S3_BUCKET"], os.environ.get("NEXUS_S3_PREFIX", ""))
    return LocalBackend(os.environ.get("NEXUS_STORAGE_ROOT", "./.data/storage"))