/**
 * Hyperledger Indy Service Integration
 * Provides bridge between Ring-LWE DIDs and Indy ledger
 */
class IndyService {
    constructor(config) {
        this.config = config;
        this.poolHandle = null;
        this.walletHandle = null;
        this.stewardDid = null;
        this.stewardKey = null;
    }

    /**
     * Initialize Indy service
     */
    async initialize() {
        try {
            // Try to load Indy SDK
            this.indy = require('indy-sdk');
            
            // Open pool ledger
            this.poolHandle = await this.indy.openPoolLedger(
                this.config.poolName, 
                {}
            );
            
            // Open or create wallet
            try {
                this.walletHandle = await this.indy.openWallet(
                    this.config.walletConfig,
                    this.config.walletCredentials
                );
            } catch (error) {
                if (error.indyCode === 203) {
                    // Wallet doesn't exist, create it
                    await this.indy.createWallet(
                        this.config.walletConfig,
                        this.config.walletCredentials
                    );
                    this.walletHandle = await this.indy.openWallet(
                        this.config.walletConfig,
                        this.config.walletCredentials
                    );
                } else {
                    throw error;
                }
            }
            
            // Create steward DID if needed
            await this.createStewardDID();
            
            console.log('✅ Indy service initialized successfully');
            return true;
            
        } catch (error) {
            console.error('❌ Indy service initialization failed:', error.message);
            return false;
        }
    }

    /**
     * Create steward DID for trust anchor operations
     */
    async createStewardDID() {
        try {
            // Use a deterministic seed for the steward
            const stewardSeed = 'indian_government_steward_seed_';
            
            const [did, verkey] = await this.indy.createAndStoreMyDid(
                this.walletHandle,
                { seed: stewardSeed }
            );
            
            this.stewardDid = did;
            this.stewardKey = verkey;
            
            console.log(`📋 Steward DID created: ${did}`);
            
        } catch (error) {
            // DID might already exist
            console.log('⚠️  Using existing steward DID');
        }
    }

    /**
     * Create Indy DID from Ring-LWE DID document
     */
    async createIndyDIDFromRingLWE(ringLWEDidDocument) {
        if (!this.indy) {
            throw new Error('Indy SDK not available');
        }

        try {
            // Extract information from Ring-LWE DID document
            const ringLWEDID = ringLWEDidDocument.id;
            const personalInfo = ringLWEDidDocument.personalInfo;
            
            // Create deterministic seed from Ring-LWE DID
            const seed = this.createSeedFromRingLWEDID(ringLWEDID);
            
            // Create Indy DID with the seed
            const [indyDid, indyVerkey] = await this.indy.createAndStoreMyDid(
                this.walletHandle,
                { seed }
            );
            
            // Create NYM transaction to register on ledger
            const nymRequest = await this.indy.buildNymRequest(
                this.stewardDid,
                indyDid,
                indyVerkey,
                `RingLWE-${personalInfo.transformedName}`,
                'ENDORSER'
            );
            
            // Sign and submit the transaction
            const signedNymRequest = await this.indy.signRequest(
                this.walletHandle,
                this.stewardDid,
                nymRequest
            );
            
            const nymResponse = await this.indy.submitRequest(
                this.poolHandle,
                signedNymRequest
            );
            
            console.log(`🔗 Ring-LWE DID registered on Indy: ${indyDid}`);
            
            return {
                success: true,
                did: indyDid,
                verkey: indyVerkey,
                alias: `RingLWE-${personalInfo.transformedName}`,
                ringLWEDID,
                ledgerResponse: nymResponse
            };
            
        } catch (error) {
            console.error('Error registering Ring-LWE DID on Indy:', error);
            throw error;
        }
    }

    /**
     * Create deterministic seed from Ring-LWE DID
     */
    createSeedFromRingLWEDID(ringLWEDID) {
        const crypto = require('crypto');
        
        // Create hash of Ring-LWE DID
        const hash = crypto.createHash('sha256')
            .update(ringLWEDID)
            .digest('hex');
        
        // Take first 32 characters for seed (32 bytes = 64 hex chars, but Indy expects 32)
        return hash.substring(0, 32);
    }

    /**
     * Create schema for verifiable credentials
     */
    async createSchema(schemaName, schemaVersion, attributes) {
        if (!this.indy) {
            throw new Error('Indy SDK not available');
        }

        try {
            const [schemaId, schema] = await this.indy.issuerCreateSchema(
                this.stewardDid,
                schemaName,
                schemaVersion,
                attributes
            );
            
            const schemaRequest = await this.indy.buildSchemaRequest(
                this.stewardDid,
                schema
            );
            
            const signedSchemaRequest = await this.indy.signRequest(
                this.walletHandle,
                this.stewardDid,
                schemaRequest
            );
            
            const schemaResponse = await this.indy.submitRequest(
                this.poolHandle,
                signedSchemaRequest
            );
            
            return {
                schemaId,
                schema,
                response: schemaResponse
            };
            
        } catch (error) {
            console.error('Error creating schema:', error);
            throw error;
        }
    }

    /**
     * Create credential definition
     */
    async createCredentialDefinition(schemaId, tag = 'default') {
        if (!this.indy) {
            throw new Error('Indy SDK not available');
        }

        try {
            const [credDefId, credDef] = await this.indy.issuerCreateAndStoreCredentialDef(
                this.walletHandle,
                this.stewardDid,
                schemaId,
                tag,
                'CL',
                { support_revocation: false }
            );
            
            const credDefRequest = await this.indy.buildCredDefRequest(
                this.stewardDid,
                credDef
            );
            
            const signedCredDefRequest = await this.indy.signRequest(
                this.walletHandle,
                this.stewardDid,
                credDefRequest
            );
            
            const credDefResponse = await this.indy.submitRequest(
                this.poolHandle,
                signedCredDefRequest
            );
            
            return {
                credDefId,
                credDef,
                response: credDefResponse
            };
            
        } catch (error) {
            console.error('Error creating credential definition:', error);
            throw error;
        }
    }

    /**
     * Close Indy service connections
     */
    async close() {
        try {
            if (this.walletHandle) {
                await this.indy.closeWallet(this.walletHandle);
            }
            if (this.poolHandle) {
                await this.indy.closePoolLedger(this.poolHandle);
            }
            console.log('✅ Indy service closed successfully');
        } catch (error) {
            console.error('⚠️  Error closing Indy service:', error);
        }
    }
}

/**
 * Mock Indy Service for development when Indy SDK is not available
 */
class MockIndyService {
    constructor(config) {
        this.config = config;
        console.log('🧪 Using Mock Indy Service (development mode)');
    }

    async initialize() {
        console.log('✅ Mock Indy service initialized');
        return true;
    }

    async createIndyDIDFromRingLWE(ringLWEDidDocument) {
        // Generate mock DID
        const mockDid = 'TL' + Math.random().toString(36).substring(2, 18);
        const mockVerkey = '~' + Math.random().toString(36).substring(2, 18);
        
        console.log(`🧪 Mock Indy DID created: ${mockDid}`);
        
        return {
            success: true,
            did: mockDid,
            verkey: mockVerkey,
            alias: `RingLWE-${ringLWEDidDocument.personalInfo.transformedName}`,
            ringLWEDID: ringLWEDidDocument.id,
            ledgerResponse: { op: "REPLY", result: { txnMetadata: { seqNo: 1 } } }
        };
    }

    async createSchema(schemaName, schemaVersion, attributes) {
        const mockSchemaId = `${this.config.name}:2:${schemaName}:${schemaVersion}`;
        console.log(`🧪 Mock schema created: ${mockSchemaId}`);
        
        return {
            schemaId: mockSchemaId,
            schema: { name: schemaName, version: schemaVersion, attributes },
            response: { op: "REPLY" }
        };
    }

    async createCredentialDefinition(schemaId, tag = 'default') {
        const mockCredDefId = `${this.config.name}:3:CL:${schemaId}:${tag}`;
        console.log(`🧪 Mock credential definition created: ${mockCredDefId}`);
        
        return {
            credDefId: mockCredDefId,
            credDef: { schemaId, tag, type: 'CL' },
            response: { op: "REPLY" }
        };
    }

    async close() {
        console.log('✅ Mock Indy service closed');
    }
}

module.exports = IndyService;
module.exports.MockIndyService = MockIndyService;
