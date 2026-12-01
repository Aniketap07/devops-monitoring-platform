from cryptography.fernet import Fernet
from app.config import settings
import base64
import hashlib

def _get_fernet() -> Fernet:
    key = settings.ENCRYPTION_KEY
    if not key:
        # Fallback deterministic key
        key = base64.urlsafe_b64encode(hashlib.sha256(b"devopshub-secret-salt").digest()).decode()
    try:
        return Fernet(key.encode() if isinstance(key, str) else key)
    except Exception:
        # If key is not valid 32-byte urlsafe base64, hash it to make it valid
        hashed = hashlib.sha256(key.encode() if isinstance(key, str) else key).digest()
        safe_key = base64.urlsafe_b64encode(hashed)
        return Fernet(safe_key)

def encrypt_secret(secret: str) -> str:
    """Encrypts plaintext secret (password or private key) using Fernet AES-256."""
    if not secret:
        return ""
    f = _get_fernet()
    return f.encrypt(secret.encode("utf-8")).decode("utf-8")

def decrypt_secret(encrypted_text: str) -> str:
    """Decrypts ciphertext into original plaintext."""
    if not encrypted_text:
        return ""
    f = _get_fernet()
    try:
        return f.decrypt(encrypted_text.encode("utf-8")).decode("utf-8")
    except Exception as e:
        raise ValueError(f"Failed to decrypt credential: {str(e)}")
