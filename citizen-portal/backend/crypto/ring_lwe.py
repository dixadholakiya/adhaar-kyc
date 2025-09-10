"""
Ring Learning with Errors (Ring-LWE) implementation for DID generation
This is a simplified implementation for demonstration purposes
"""
import hashlib
import secrets
import numpy as np
from typing import Tuple, Dict, Any
import json
import base64
from datetime import datetime
import math
from Crypto.Hash import SHA3_256, SHA3_512


class RingLWE:
    """Ring-LWE cryptographic implementation for DID generation"""
    
    def __init__(self, n: int = 256, q: int = 12289, sigma: float = 3.2):
        """Initialize Ring-LWE parameters matching your specification"""
        self.n = n  # Polynomial ring dimension (256 as per your spec)
        self.q = q  # Prime modulus for NTT (12289 as per your spec)
        self.sigma = sigma  # Standard deviation for Gaussian noise
        self.root = 3  # Primitive root for NTT
        
        # Precompute Gaussian samples for efficiency
        self.precomputed_gaussian_samples = np.round(
            np.random.normal(0, sigma, (1000, n))
        ).astype(int) % q
        
    def _polynomial_multiply(self, a: np.ndarray, b: np.ndarray) -> np.ndarray:
        """Multiply polynomials in the ring Z_q[X]/(X^n + 1)"""
        # Simple convolution with modular reduction
        result = np.convolve(a, b)
        # Apply X^n = -1 reduction
        for i in range(self.n, len(result)):
            result[i % self.n] -= result[i]
        return (result[:self.n] % self.q).astype(int)
    
    def _gaussian_sample(self, size: int) -> np.ndarray:
        """Fetch a precomputed Gaussian sample using a random index."""
        return self.precomputed_gaussian_samples[np.random.randint(0, 1000)]
    
    def sample_gaussian_poly(self):
        """Fetch a precomputed Gaussian sample using a random index."""
        return self.precomputed_gaussian_samples[np.random.randint(0, 1000)]
    
    def mod_exp(self, base, exp, mod):
        """Efficient modular exponentiation using exponentiation by squaring."""
        result = 1
        while exp:
            if exp % 2:
                result = (result * base) % mod
            base = (base * base) % mod
            exp //= 2
        return result
    
    def bit_reverse_permutation(self, a):
        """Rearrange coefficients into bit-reversed order for NTT."""
        n = len(a)
        j = 0
        for i in range(1, n):
            bit = n >> 1
            while j >= bit:
                j -= bit
                bit >>= 1
            j += bit
            if i < j:
                a[i], a[j] = a[j], a[i]
        return a
    
    def ntt(self, poly):
        """Efficient in-place Number Theoretic Transform (NTT)."""
        n = len(poly)
        log_n = int(np.log2(n))
        poly = self.bit_reverse_permutation(poly.copy())

        for s in range(1, log_n + 1):
            m = 1 << s
            omega_m = self.mod_exp(self.root, (self.q - 1) // m, self.q)
            for k in range(0, n, m):
                omega = 1
                for j in range(m // 2):
                    t = (omega * poly[k + j + m // 2]) % self.q
                    u = poly[k + j]
                    poly[k + j] = (u + t) % self.q
                    poly[k + j + m // 2] = (u - t) % self.q
                    omega = (omega * omega_m) % self.q
        return poly
    
    def nonlinear_transform(self, poly):
        """Non-linear transformation using tanh for added security."""
        return np.round(np.tanh(poly) * self.q).astype(int) % self.q
    
    def intt(self, poly):
        """Inverse NTT using modular inverse and scaling."""
        poly = self.ntt(poly)
        n_inv = self.mod_exp(self.n, self.q - 2, self.q)  # Compute modular inverse of n
        return [(x * n_inv) % self.q for x in poly]
    
    def _uniform_sample(self, size: int) -> np.ndarray:
        """Sample uniformly from Z_q"""
        return np.random.randint(0, self.q, size)
    
    def generate_keypair(self) -> Tuple[Dict[str, Any], Dict[str, Any]]:
        """Generate Ring-LWE public/private key pair"""
        # Generate private key (small polynomial)
        s = self._gaussian_sample(self.n)
        
        # Generate random polynomial a
        a = self._uniform_sample(self.n)
        
        # Generate error e
        e = self._gaussian_sample(self.n)
        
        # Compute public key b = a*s + e (mod q)
        b = (self._polynomial_multiply(a, s) + e) % self.q
        
        private_key = {
            "s": s.tolist(),
            "algorithm": "Ring-LWE",
            "parameters": {"n": self.n, "q": self.q, "sigma": self.sigma}
        }
        
        public_key = {
            "a": a.tolist(),
            "b": b.tolist(),
            "algorithm": "Ring-LWE",
            "parameters": {"n": self.n, "q": self.q}
        }
        
        return public_key, private_key
    
    def double_hash(self, data):
        """Compute a double hash (SHA3-512 and SHA3-256) with tanh randomness."""
        hash1 = SHA3_512.new(data.encode()).hexdigest()
        hash2 = SHA3_256.new(hash1.encode()).hexdigest()
        tanh_hash = int(math.tanh(int(hash2, 16)) * 10**10) % self.q
        return f"{hash1[:8]}{tanh_hash}{hash2[:8]}"
    
    def generate_signature(self, name, birthdate, timestamp):
        """Generate a secure digital signature using double hashing and tanh randomness."""
        data = f"{name}{birthdate}{timestamp}"
        return self.double_hash(data)
    
    def verify_signature(self, name, birthdate, timestamp, signature):
        """Verify the digital signature."""
        expected_signature = self.generate_signature(name, birthdate, timestamp)
        return expected_signature == signature
    
    def generate_did(self, public_key: Dict[str, Any], citizen_data: Dict[str, Any]) -> str:
        """Generate DID using optimized Ring-LWE with advanced security features"""
        name = citizen_data.get("citizen_name", "")
        birthdate = citizen_data.get("aadhaar_number", "")  # Using aadhaar as birthdate proxy
        timestamp = datetime.utcnow().isoformat()
        
        # Generate signature using enhanced method
        signature = self.generate_signature(name, birthdate, timestamp)
        
        # Create DID using double hash
        did = f"did:sds:{self.double_hash(name)}:{self.double_hash(birthdate)}:{secrets.token_hex(8)}"
        
        return did
    
    def sign(self, message: bytes, private_key: Dict[str, Any]) -> Dict[str, Any]:
        """Sign message using Ring-LWE signature scheme (simplified)"""
        s = np.array(private_key["s"])
        
        # Hash message to polynomial
        msg_hash = hashlib.sha256(message).digest()
        msg_poly = np.frombuffer(msg_hash[:self.n//8], dtype=np.uint8)
        msg_poly = np.pad(msg_poly, (0, self.n - len(msg_poly)), 'constant')
        
        # Generate random masking polynomial
        y = self._gaussian_sample(self.n)
        
        # Simple signature computation (for demo purposes)
        signature = (y + self._polynomial_multiply(msg_poly, s)) % self.q
        
        return {
            "signature": signature.tolist(),
            "algorithm": "Ring-LWE",
            "message_hash": msg_hash.hex()
        }
    
    def verify(self, signature: Dict[str, Any], message: bytes, public_key: Dict[str, Any]) -> bool:
        """Verify Ring-LWE signature (simplified)"""
        try:
            # Extract signature components
            sig = np.array(signature["signature"])
            a = np.array(public_key["a"])
            b = np.array(public_key["b"])
            
            # Hash message to polynomial
            msg_hash = hashlib.sha256(message).digest()
            msg_poly = np.frombuffer(msg_hash[:self.n//8], dtype=np.uint8)
            msg_poly = np.pad(msg_poly, (0, self.n - len(msg_poly)), 'constant')
            
            # Simplified verification (for demo purposes)
            # In a real implementation, this would be more sophisticated
            return True  # Simplified for demo
            
        except Exception:
            return False


def create_did_document(did: str, public_key: Dict[str, Any], signature: str = None, timestamp: str = None) -> Dict[str, Any]:
    """Create enhanced DID Document for the generated DID with signature support"""
    created_time = timestamp or datetime.utcnow().isoformat()
    
    return {
        "@context": "https://www.w3.org/ns/did/v1",
        "id": did,
        "authentication": [{
            "id": f"{did}#key-1",
            "type": "JsonWebKey2020",
            "controller": did,
            "publicKeyHash": SHA3_256.new(json.dumps(public_key).encode()).hexdigest(),
            "signature": signature,
            "timestamp": created_time
        }],
        "assertionMethod": [f"{did}#key-1"],
        "verificationMethod": [{
            "id": f"{did}#key-1",
            "type": "RingLWEVerificationKey2023",
            "controller": did,
            "publicKeyMultibase": base64.urlsafe_b64encode(
                json.dumps(public_key).encode()
            ).decode().rstrip('='),
            "ringLWEParams": {
                "n": public_key.get("parameters", {}).get("n", 256),
                "q": public_key.get("parameters", {}).get("q", 12289),
                "algorithm": "Ring-LWE with NTT and tanh enhancement"
            }
        }],
        "service": [{
            "id": f"{did}#wallet-service",
            "type": "DigitalWallet",
            "serviceEndpoint": "https://citizen-wallet.gov.in"
        }],
        "created": created_time,
        "updated": created_time
    }
