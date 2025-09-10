const express = require('express');
const router = express.Router();
const { RingLWE, AadhaarDIDUtils } = require('../lib/crypto/ring-lwe');
const IndyService = require('../lib/indy/service');
const fs = require('fs').promises;
const path = require('path');

// Initialize Ring-LWE crypto
const ringLWE = new RingLWE();

// DID registry storage path
const DID_REGISTRY_PATH = path.join(__dirname, '../tmp/did_registry.json');
const DIDS_STORAGE_PATH = path.join(__dirname, '../tmp/dids');

/**
 * Ensure storage directories exist
 */
async function ensureStorageExists() {
    try {
        await fs.mkdir(path.dirname(DID_REGISTRY_PATH), { recursive: true });
        await fs.mkdir(DIDS_STORAGE_PATH, { recursive: true });
    } catch (error) {
        console.error('Error creating storage directories:', error);
    }
}

/**
 * Load DID registry from file
 */
async function loadDIDRegistry() {
    try {
        const data = await fs.readFile(DID_REGISTRY_PATH, 'utf8');
        return JSON.parse(data);
    } catch (error) {
        // Return empty registry if file doesn't exist
        return { dids: [], count: 0, lastUpdated: null };
    }
}

/**
 * Save DID registry to file
 */
async function saveDIDRegistry(registry) {
    await ensureStorageExists();
    registry.lastUpdated = new Date().toISOString();
    await fs.writeFile(DID_REGISTRY_PATH, JSON.stringify(registry, null, 2));
}

/**
 * Save individual DID document
 */
async function saveDIDDocument(did, didDocument) {
    await ensureStorageExists();
    const filename = `${did.replace(/:/g, '_')}.json`;
    const filepath = path.join(DIDS_STORAGE_PATH, filename);
    await fs.writeFile(filepath, JSON.stringify(didDocument, null, 2));
}

/**
 * POST /did/create - Create new Ring-LWE DID from personal information
 */
router.post('/create', async (req, res) => {
    try {
        const { name, aadhaarNumber, birthDate, email, phoneNumber } = req.body;

        // Validate required fields
        if (!name || !aadhaarNumber || !birthDate) {
            return res.status(400).json({
                success: false,
                error: 'Missing required fields: name, aadhaarNumber, birthDate'
            });
        }

        // Validate Aadhaar number
        if (!AadhaarDIDUtils.validateAadhaar(aadhaarNumber)) {
            return res.status(400).json({
                success: false,
                error: 'Invalid Aadhaar number'
            });
        }

        // Prepare personal information
        const personalInfo = {
            name,
            aadhaarNumber,
            birthDate,
            email: email || '',
            phoneNumber: phoneNumber || ''
        };

        // Generate Ring-LWE DID
        const didResult = AadhaarDIDUtils.generateGovernmentDID(personalInfo, ringLWE);

        // Create comprehensive DID document
        const didDocument = didResult.didDocument;
        didDocument.personalInfo = {
            transformedName: didResult.transformedName,
            originalName: name,
            birthDate,
            email,
            phoneNumber,
            aadhaarHash: didResult.personalInfo.aadhaarHash
        };

        // Save DID document
        await saveDIDDocument(didResult.did, didDocument);

        // Update registry
        const registry = await loadDIDRegistry();
        registry.dids.push({
            did: didResult.did,
            name: didResult.transformedName,
            originalName: name,
            created: didResult.metadata.created,
            status: 'active',
            type: 'citizen'
        });
        registry.count = registry.dids.length;
        await saveDIDRegistry(registry);

        // Store in session for future reference
        req.session.currentDID = {
            did: didResult.did,
            name: didResult.transformedName
        };

        res.json({
            success: true,
            did: didResult.did,
            didDocument,
            transformedName: didResult.transformedName,
            message: `DID created successfully${name !== didResult.transformedName ? ` (${name} → ${didResult.transformedName})` : ''}`,
            metadata: didResult.metadata
        });

    } catch (error) {
        console.error('DID creation error:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to create DID',
            message: error.message
        });
    }
});

/**
 * GET /did/resolve/:did - Resolve DID to document
 */
router.get('/resolve/:did', async (req, res) => {
    try {
        const { did } = req.params;
        
        // Load DID document from storage
        const filename = `${did.replace(/:/g, '_')}.json`;
        const filepath = path.join(DIDS_STORAGE_PATH, filename);
        
        const didDocument = JSON.parse(await fs.readFile(filepath, 'utf8'));
        
        res.json({
            success: true,
            did,
            didDocument,
            resolved: true,
            timestamp: new Date().toISOString()
        });

    } catch (error) {
        res.status(404).json({
            success: false,
            error: 'DID not found',
            did: req.params.did,
            message: error.message
        });
    }
});

/**
 * POST /did/verify - Verify DID signature
 */
router.post('/verify', async (req, res) => {
    try {
        const { did, message, signature } = req.body;

        if (!did || !message || !signature) {
            return res.status(400).json({
                success: false,
                error: 'Missing required fields: did, message, signature'
            });
        }

        // Resolve DID document
        const filename = `${did.replace(/:/g, '_')}.json`;
        const filepath = path.join(DIDS_STORAGE_PATH, filename);
        const didDocument = JSON.parse(await fs.readFile(filepath, 'utf8'));

        // Get public key from DID document
        const verificationMethod = didDocument.verificationMethod[0];
        const publicKey = verificationMethod.publicKeyRingLWE;

        // Verify signature
        const isValid = ringLWE.verifySignature(message, JSON.stringify(signature), publicKey);

        res.json({
            success: true,
            valid: isValid,
            did,
            verificationMethod: verificationMethod.id,
            timestamp: new Date().toISOString()
        });

    } catch (error) {
        console.error('Signature verification error:', error);
        res.status(500).json({
            success: false,
            error: 'Verification failed',
            message: error.message
        });
    }
});

/**
 * GET /did/registry - List all registered DIDs
 */
router.get('/registry', async (req, res) => {
    try {
        const registry = await loadDIDRegistry();
        
        res.json({
            success: true,
            registry,
            total: registry.count
        });

    } catch (error) {
        console.error('Registry retrieval error:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to retrieve registry',
            message: error.message
        });
    }
});

/**
 * POST /did/register-on-ledger - Register Ring-LWE DID on Indy ledger
 */
router.post('/register-on-ledger', async (req, res) => {
    try {
        const { did } = req.body;

        if (!did) {
            return res.status(400).json({
                success: false,
                error: 'DID is required'
            });
        }

        // Check if Indy is available
        if (!req.app.get('indyReady')) {
            return res.status(503).json({
                success: false,
                error: 'Indy ledger not available',
                message: 'Running in development mode without Indy integration'
            });
        }

        // Get DID document
        const filename = `${did.replace(/:/g, '_')}.json`;
        const filepath = path.join(DIDS_STORAGE_PATH, filename);
        const didDocument = JSON.parse(await fs.readFile(filepath, 'utf8'));

        // Initialize Indy service
        const indyService = new IndyService(req.agentConfig);
        
        // Create Indy DID from Ring-LWE DID
        const indyResult = await indyService.createIndyDIDFromRingLWE(didDocument);

        // Update DID document with Indy information
        didDocument.equivalentId = [`did:indy:${indyResult.did}`];
        didDocument.service.push({
            id: `${did}#indy-ledger`,
            type: "IndyLedgerService",
            serviceEndpoint: `https://ledger.hyperledger.org/did:indy:${indyResult.did}`
        });

        // Save updated DID document
        await saveDIDDocument(did, didDocument);

        res.json({
            success: true,
            ringLWEDID: did,
            indyDID: indyResult.did,
            verkey: indyResult.verkey,
            message: 'DID successfully registered on Indy ledger',
            ledgerResponse: indyResult
        });

    } catch (error) {
        console.error('Ledger registration error:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to register on ledger',
            message: error.message
        });
    }
});

/**
 * GET /did/info - Get system information
 */
router.get('/info', async (req, res) => {
    try {
        const registry = await loadDIDRegistry();
        
        res.json({
            success: true,
            system: {
                name: 'Indian Government Ring-LWE DID System',
                version: '1.0.0',
                algorithm: 'Ring-LWE-512',
                quantumResistant: true,
                indyIntegration: req.app.get('indyReady'),
                features: [
                    'Aadhaar-based DID generation',
                    'Quantum-resistant cryptography',
                    'W3C DID compliance',
                    'Hyperledger Indy integration',
                    'Government service compatibility'
                ]
            },
            statistics: {
                totalDIDs: registry.count,
                lastUpdate: registry.lastUpdated
            },
            endpoints: {
                create: 'POST /did/create',
                resolve: 'GET /did/resolve/:did',
                verify: 'POST /did/verify',
                registry: 'GET /did/registry',
                registerOnLedger: 'POST /did/register-on-ledger'
            }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            error: 'Failed to get system info',
            message: error.message
        });
    }
});

module.exports = router;
