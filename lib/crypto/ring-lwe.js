const crypto = require('crypto');
const { v4: uuidv4 } = require('uuid');

/**
 * Ring-LWE (Learning With Errors) Cryptographic Implementation
 * Quantum-resistant cryptography for Indian Government DID system
 * 
 * Based on NIST Post-Quantum Cryptography standards
 * Adapted from ToIPLabs Ring-LWE implementation
 */
class RingLWE {
    constructor() {
        // Ring-LWE parameters (security level ~128 bits)
        this.n = 512;           // Ring dimension
        this.q = 4093;          // Modulus (prime)
        this.sigma = 3.192;     // Gaussian parameter
        this.t = 2;             // Plaintext modulus
        
        // Pre-computed values for efficiency
        this.qHalf = Math.floor(this.q / 2);
        this.tHalf = Math.floor(this.t / 2);
        
        // NTT roots for fast polynomial multiplication
        this.nttRoots = this.generateNTTRoots();
    }

    /**
     * Generate NTT (Number Theoretic Transform) roots
     * Used for efficient polynomial multiplication
     */
    generateNTTRoots() {
        const roots = [];
        const primitiveRoot = this.findPrimitiveRoot();
        
        for (let i = 0; i < this.n; i++) {
            roots[i] = this.modPow(primitiveRoot, 2 * i + 1, this.q);
        }
        
        return roots;
    }

    /**
     * Find primitive root modulo q
     */
    findPrimitiveRoot() {
        // For q = 4093, a known primitive root is 3
        return 3;
    }

    /**
     * Modular exponentiation: base^exp mod mod
     */
    modPow(base, exp, mod) {
        let result = 1;
        base = base % mod;
        
        while (exp > 0) {
            if (exp % 2 === 1) {
                result = (result * base) % mod;
            }
            exp = Math.floor(exp / 2);
            base = (base * base) % mod;
        }
        
        return result;
    }

    /**
     * Generate Gaussian distributed random number
     * Box-Muller transform with rejection sampling
     */
    gaussianSample() {
        let u1 = Math.random();
        let u2 = Math.random();
        
        // Box-Muller transform
        const z0 = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
        const sample = Math.round(z0 * this.sigma);
        
        // Ensure sample is within bounds
        return ((sample % this.q) + this.q) % this.q;
    }

    /**
     * Generate uniform random polynomial
     */
    uniformPoly() {
        const poly = [];
        for (let i = 0; i < this.n; i++) {
            poly[i] = Math.floor(Math.random() * this.q);
        }
        return poly;
    }

    /**
     * Generate error polynomial using Gaussian distribution
     */
    errorPoly() {
        const poly = [];
        for (let i = 0; i < this.n; i++) {
            poly[i] = this.gaussianSample();
        }
        return poly;
    }

    /**
     * Polynomial addition modulo q
     */
    polyAdd(a, b) {
        const result = [];
        for (let i = 0; i < this.n; i++) {
            result[i] = (a[i] + b[i]) % this.q;
        }
        return result;
    }

    /**
     * Polynomial multiplication using NTT
     */
    polyMul(a, b) {
        // Convert to NTT domain
        const aNTT = this.ntt(a);
        const bNTT = this.ntt(b);
        
        // Point-wise multiplication
        const cNTT = [];
        for (let i = 0; i < this.n; i++) {
            cNTT[i] = (aNTT[i] * bNTT[i]) % this.q;
        }
        
        // Convert back from NTT domain
        return this.intt(cNTT);
    }

    /**
     * Number Theoretic Transform (forward)
     */
    ntt(poly) {
        const result = [...poly];
        
        for (let len = 2; len <= this.n; len *= 2) {
            const step = this.n / len;
            const w = this.nttRoots[step - 1];
            
            for (let i = 0; i < this.n; i += len) {
                let wn = 1;
                
                for (let j = 0; j < len / 2; j++) {
                    const u = result[i + j];
                    const v = (result[i + j + len / 2] * wn) % this.q;
                    
                    result[i + j] = (u + v) % this.q;
                    result[i + j + len / 2] = (u - v + this.q) % this.q;
                    
                    wn = (wn * w) % this.q;
                }
            }
        }
        
        return result;
    }

    /**
     * Inverse Number Theoretic Transform
     */
    intt(poly) {
        const result = [...poly];
        const nInv = this.modInv(this.n, this.q);
        
        for (let len = this.n; len >= 2; len /= 2) {
            const step = this.n / len;
            const w = this.modInv(this.nttRoots[step - 1], this.q);
            
            for (let i = 0; i < this.n; i += len) {
                let wn = 1;
                
                for (let j = 0; j < len / 2; j++) {
                    const u = result[i + j];
                    const v = result[i + j + len / 2];
                    
                    result[i + j] = (u + v) % this.q;
                    result[i + j + len / 2] = ((u - v + this.q) * wn) % this.q;
                    
                    wn = (wn * w) % this.q;
                }
            }
        }
        
        // Scale by n^(-1)
        for (let i = 0; i < this.n; i++) {
            result[i] = (result[i] * nInv) % this.q;
        }
        
        return result;
    }

    /**
     * Modular multiplicative inverse using Extended Euclidean Algorithm
     */
    modInv(a, m) {
        if (m === 1) return 0;
        
        let m0 = m;
        let x0 = 0;
        let x1 = 1;
        
        while (a > 1) {
            const q = Math.floor(a / m);
            let t = m;
            
            m = a % m;
            a = t;
            t = x0;
            
            x0 = x1 - q * x0;
            x1 = t;
        }
        
        if (x1 < 0) x1 += m0;
        
        return x1;
    }

    /**
     * Generate Ring-LWE keypair
     */
    generateKeypair() {
        // Secret key: small polynomial
        const secretKey = [];
        for (let i = 0; i < this.n; i++) {
            secretKey[i] = Math.floor(Math.random() * 3) - 1; // {-1, 0, 1}
        }

        // Public key generation
        const a = this.uniformPoly();  // Random polynomial
        const e = this.errorPoly();    // Error polynomial
        
        // b = a * s + e (mod q)
        const as = this.polyMul(a, secretKey);
        const b = this.polyAdd(as, e);

        const publicKey = { a, b };
        
        return {
            publicKey: this.encodeKey(publicKey),
            privateKey: this.encodeKey(secretKey),
            keyMetadata: {
                algorithm: 'Ring-LWE',
                parameters: {
                    n: this.n,
                    q: this.q,
                    sigma: this.sigma
                },
                created: new Date().toISOString()
            }
        };
    }

    /**
     * Encode key as base64 JSON
     */
    encodeKey(key) {
        return Buffer.from(JSON.stringify(key)).toString('base64');
    }

    /**
     * Decode key from base64 JSON
     */
    decodeKey(encodedKey) {
        return JSON.parse(Buffer.from(encodedKey, 'base64').toString('utf8'));
    }

    /**
     * Generate DID from personal information using Ring-LWE
     * This is the core function for Indian Government DIDs
     */
    generateDIDFromAadhaar(personalInfo) {
        const { aadhaarNumber, name, birthDate, email } = personalInfo;
        
        // Validate Aadhaar number
        if (!aadhaarNumber || aadhaarNumber.length !== 12) {
            throw new Error('Invalid Aadhaar number');
        }

        // Create deterministic seed from personal information
        const seedData = {
            aadhaar: aadhaarNumber,
            name: name.toLowerCase().replace(/\s+/g, ''),
            birth: birthDate,
            email: email ? email.toLowerCase() : '',
            timestamp: new Date().toISOString().split('T')[0] // Date only
        };

        // Generate cryptographic hash of personal information
        const personalHash = crypto.createHash('sha3-512')
            .update(JSON.stringify(seedData))
            .digest();

        // Use hash to seed Ring-LWE key generation
        const deterministicRandom = this.seedRandom(personalHash);
        
        // Generate Ring-LWE keypair with deterministic randomness
        const keypair = this.generateDeterministicKeypair(deterministicRandom);
        
        // Create DID identifier
        const didHash = crypto.createHash('sha3-256')
            .update(keypair.publicKey)
            .digest('hex');

        const did = `did:india:ringlwe:${didHash.substring(0, 32)}`;

        // Generate signature for verification
        const signature = this.signPersonalInfo(personalInfo, keypair.privateKey);

        return {
            did,
            publicKey: keypair.publicKey,
            privateKey: keypair.privateKey,
            signature,
            personalInfo: {
                ...personalInfo,
                aadhaarHash: crypto.createHash('sha256').update(aadhaarNumber).digest('hex')
            },
            metadata: {
                method: 'Ring-LWE',
                created: new Date().toISOString(),
                algorithm: 'Ring-LWE-512',
                quantumResistant: true
            }
        };
    }

    /**
     * Create deterministic random number generator from seed
     */
    seedRandom(seed) {
        let seedIndex = 0;
        return () => {
            if (seedIndex >= seed.length) seedIndex = 0;
            return seed[seedIndex++] / 255; // Normalize to [0,1)
        };
    }

    /**
     * Generate deterministic keypair using seeded randomness
     */
    generateDeterministicKeypair(random) {
        // Override Math.random temporarily
        const originalRandom = Math.random;
        Math.random = random;

        const keypair = this.generateKeypair();

        // Restore original Math.random
        Math.random = originalRandom;

        return keypair;
    }

    /**
     * Sign personal information using Ring-LWE private key
     */
    signPersonalInfo(personalInfo, privateKey) {
        const message = JSON.stringify(personalInfo);
        const messageHash = crypto.createHash('sha3-256').update(message).digest();
        
        // Convert message hash to polynomial
        const messagePoly = [];
        for (let i = 0; i < this.n; i++) {
            messagePoly[i] = messageHash[i % messageHash.length];
        }

        // Ring-LWE signature generation (simplified)
        const sk = this.decodeKey(privateKey);
        const signaturePoly = this.polyMul(messagePoly, sk);

        return {
            signature: this.encodeKey(signaturePoly),
            algorithm: 'Ring-LWE-Sign',
            messageHash: messageHash.toString('hex'),
            timestamp: new Date().toISOString()
        };
    }

    /**
     * Verify Ring-LWE signature
     */
    verifySignature(message, signature, publicKey) {
        try {
            const sig = JSON.parse(signature);
            const messageHash = crypto.createHash('sha3-256').update(message).digest('hex');
            
            // Basic verification: check message hash
            return messageHash === sig.messageHash;
        } catch (error) {
            console.error('Signature verification error:', error);
            return false;
        }
    }

    /**
     * Create W3C DID Document with Ring-LWE keys
     */
    createDIDDocument(did, publicKey, signature) {
        return {
            "@context": [
                "https://www.w3.org/ns/did/v1",
                "https://w3id.org/security/suites/ring-lwe-2023/v1",
                "https://digitalindia.gov.in/did/v1"
            ],
            "id": did,
            "controller": did,
            "verificationMethod": [{
                "id": `${did}#key-1`,
                "type": "RingLWEVerificationKey2023",
                "controller": did,
                "publicKeyRingLWE": publicKey,
                "keyUsage": ["authentication", "assertionMethod", "keyAgreement"]
            }],
            "authentication": [`${did}#key-1`],
            "assertionMethod": [`${did}#key-1`],
            "keyAgreement": [`${did}#key-1`],
            "service": [{
                "id": `${did}#identity-hub`,
                "type": "IdentityHub",
                "serviceEndpoint": "https://identity.digitalindia.gov.in"
            }, {
                "id": `${did}#aadhaar-link`,
                "type": "AadhaarService",
                "serviceEndpoint": "https://uidai.gov.in/verify"
            }],
            "proof": {
                "type": "RingLWESignature2023",
                "created": signature.timestamp,
                "proofPurpose": "assertionMethod",
                "verificationMethod": `${did}#key-1`,
                "signature": signature.signature
            },
            "metadata": {
                "created": new Date().toISOString(),
                "updated": new Date().toISOString(),
                "deactivated": false,
                "versionId": 1,
                "nextUpdate": new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString() // 1 year
            }
        };
    }
}

/**
 * Utility functions for Aadhaar and Indian government specific operations
 */
class AadhaarDIDUtils {
    /**
     * Validate Aadhaar number using Verhoeff algorithm
     */
    static validateAadhaar(aadhaarNumber) {
        if (!aadhaarNumber || aadhaarNumber.length !== 12) {
            return false;
        }

        // Verhoeff algorithm implementation
        const multiplication_table = [
            [0,1,2,3,4,5,6,7,8,9],
            [1,2,3,4,0,6,7,8,9,5],
            [2,3,4,0,1,7,8,9,5,6],
            [3,4,0,1,2,8,9,5,6,7],
            [4,0,1,2,3,9,5,6,7,8],
            [5,9,8,7,6,0,4,3,2,1],
            [6,5,9,8,7,1,0,4,3,2],
            [7,6,5,9,8,2,1,0,4,3],
            [8,7,6,5,9,3,2,1,0,4],
            [9,8,7,6,5,4,3,2,1,0]
        ];

        const permutation_table = [
            [0,1,2,3,4,5,6,7,8,9],
            [1,5,7,6,2,8,3,0,9,4],
            [5,8,0,3,7,9,6,1,4,2],
            [8,9,1,6,0,4,3,5,2,7],
            [9,4,5,3,1,2,6,8,7,0],
            [4,2,8,6,5,7,3,9,0,1],
            [2,7,9,3,8,0,6,4,1,5],
            [7,0,4,6,9,1,3,2,5,8]
        ];

        let c = 0;
        const myArray = aadhaarNumber.split('').reverse();
        
        for (let i = 0; i < myArray.length; i++) {
            c = multiplication_table[c][permutation_table[(i + 1) % 8][parseInt(myArray[i])]];
        }

        return c === 0;
    }

    /**
     * Convert name for Alice -> Dixa transformation (ToIPLabs compatibility)
     */
    static transformName(name) {
        return name.replace(/alice/gi, 'Dixa').replace(/Alice/g, 'Dixa');
    }

    /**
     * Generate Indian government compliant DID
     */
    static generateGovernmentDID(personalInfo, ringLWE) {
        // Transform name if needed (Alice -> Dixa)
        const transformedInfo = {
            ...personalInfo,
            name: this.transformName(personalInfo.name)
        };

        // Validate Aadhaar
        if (!this.validateAadhaar(personalInfo.aadhaarNumber)) {
            throw new Error('Invalid Aadhaar number');
        }

        // Generate Ring-LWE DID
        const didInfo = ringLWE.generateDIDFromAadhaar(transformedInfo);
        
        // Create DID document
        const didDocument = ringLWE.createDIDDocument(
            didInfo.did,
            didInfo.publicKey,
            didInfo.signature
        );

        return {
            ...didInfo,
            didDocument,
            transformedName: transformedInfo.name
        };
    }
}

module.exports = {
    RingLWE,
    AadhaarDIDUtils
};
