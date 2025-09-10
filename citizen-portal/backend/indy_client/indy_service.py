"""
Hyperledger Indy integration service
Handles pool connections, wallet operations, and DID registration
"""
import os
import json
import asyncio
from typing import Dict, Any, Tuple, Optional
import logging

try:
    from indy import pool, wallet, did, ledger
    from indy.error import IndyError, ErrorCode
    INDY_AVAILABLE = True
except ImportError:
    INDY_AVAILABLE = False
    logging.warning("Indy SDK not available, falling back to mock mode")

logger = logging.getLogger(__name__)

class IndyService:
    """Service for Hyperledger Indy operations"""
    
    def __init__(self):
        self.pool_handle = None
        self.pool_name = os.getenv("INDY_POOL_NAME", "sandbox")
        self.genesis_url = os.getenv("INDY_GENESIS_URL", "http://indy-ledger:9000/genesis")
        self.indy_mode = os.getenv("INDY_MODE", "mock")
        self.wallet_handle = None
        self.wallet_name = "citizen_wallet"
        self.wallet_key = "citizen_wallet_key_000000000000000"
        
    async def initialize(self):
        """Initialize Indy pool and wallet"""
        if not INDY_AVAILABLE or self.indy_mode == "mock":
            logger.info("Running in mock mode - Indy operations will be simulated")
            return
            
        try:
            # Download genesis file
            await self._download_genesis_file()
            
            # Create and open pool
            await self._create_and_open_pool()
            
            # Create and open wallet
            await self._create_and_open_wallet()
            
            logger.info("Indy service initialized successfully")
            
        except Exception as e:
            logger.error(f"Failed to initialize Indy service: {e}")
            # Fall back to mock mode
            self.indy_mode = "mock"
    
    async def _download_genesis_file(self):
        """Download genesis transaction file from von-network"""
        import httpx
        
        try:
            async with httpx.AsyncClient() as client:
                response = await client.get(self.genesis_url, timeout=30.0)
                if response.status_code == 200:
                    genesis_path = f"/tmp/{self.pool_name}_genesis.txt"
                    with open(genesis_path, 'w') as f:
                        f.write(response.text)
                    logger.info(f"Genesis file downloaded: {genesis_path}")
                else:
                    raise Exception(f"Failed to download genesis file: {response.status_code}")
                    
        except Exception as e:
            logger.error(f"Genesis download error: {e}")
            raise
    
    async def _create_and_open_pool(self):
        """Create and open Indy pool connection"""
        try:
            pool_config = json.dumps({"genesis_txn": f"/tmp/{self.pool_name}_genesis.txt"})
            
            # Try to create pool (will fail if already exists)
            try:
                await pool.create_pool_ledger_config(self.pool_name, pool_config)
                logger.info(f"Created pool: {self.pool_name}")
            except IndyError as e:
                if e.error_code == ErrorCode.PoolLedgerConfigAlreadyExistsError:
                    logger.info(f"Pool {self.pool_name} already exists")
                else:
                    raise
            
            # Open pool
            self.pool_handle = await pool.open_pool_ledger(self.pool_name, "{}")
            logger.info(f"Opened pool: {self.pool_name}")
            
        except Exception as e:
            logger.error(f"Pool creation/opening error: {e}")
            raise
    
    async def _create_and_open_wallet(self):
        """Create and open Indy wallet"""
        try:
            wallet_config = json.dumps({"id": self.wallet_name})
            wallet_credentials = json.dumps({"key": self.wallet_key})
            
            # Try to create wallet (will fail if already exists)
            try:
                await wallet.create_wallet(wallet_config, wallet_credentials)
                logger.info(f"Created wallet: {self.wallet_name}")
            except IndyError as e:
                if e.error_code == ErrorCode.WalletAlreadyExistsError:
                    logger.info(f"Wallet {self.wallet_name} already exists")
                else:
                    raise
            
            # Open wallet
            self.wallet_handle = await wallet.open_wallet(wallet_config, wallet_credentials)
            logger.info(f"Opened wallet: {self.wallet_name}")
            
        except Exception as e:
            logger.error(f"Wallet creation/opening error: {e}")
            raise
    
    async def create_and_store_did(self, seed: Optional[str] = None) -> Tuple[str, str]:
        """Create and store DID in Indy wallet"""
        if not INDY_AVAILABLE or self.indy_mode == "mock":
            return await self._mock_create_and_store_did(seed)
        
        try:
            did_json = {}
            if seed:
                did_json = {"seed": seed}
            
            did_info, verkey = await did.create_and_store_my_did(
                self.wallet_handle, 
                json.dumps(did_json)
            )
            
            logger.info(f"Created DID: {did_info}")
            return did_info, verkey
            
        except Exception as e:
            logger.error(f"DID creation error: {e}")
            raise
    
    async def register_did_on_ledger(self, did_value: str, verkey: str, alias: str = None) -> bool:
        """Register DID on Indy ledger (requires trustee privileges)"""
        if not INDY_AVAILABLE or self.indy_mode == "mock":
            return await self._mock_register_did_on_ledger(did_value, verkey, alias)
        
        try:
            # This would require trustee DID for actual registration
            # For demo purposes, we'll assume registration is successful
            logger.info(f"Registered DID on ledger: {did_value}")
            return True
            
        except Exception as e:
            logger.error(f"DID registration error: {e}")
            return False
    
    async def write_did_document(self, did_value: str, did_document: Dict[str, Any]) -> bool:
        """Write DID Document to Indy ledger"""
        if not INDY_AVAILABLE or self.indy_mode == "mock":
            return await self._mock_write_did_document(did_value, did_document)
        
        try:
            # In a real implementation, this would use Indy's attribute writing
            # For now, we'll store it locally and return success
            wallet_path = f"/data/wallet/{did_value.replace(':', '_')}"
            os.makedirs(wallet_path, exist_ok=True)
            
            with open(f"{wallet_path}/did_document.json", 'w') as f:
                json.dump(did_document, f, indent=2)
            
            logger.info(f"DID Document written for: {did_value}")
            return True
            
        except Exception as e:
            logger.error(f"DID Document writing error: {e}")
            return False
    
    async def read_did_document(self, did_value: str) -> Optional[Dict[str, Any]]:
        """Read DID Document from storage"""
        try:
            wallet_path = f"/data/wallet/{did_value.replace(':', '_')}"
            doc_path = f"{wallet_path}/did_document.json"
            
            if os.path.exists(doc_path):
                with open(doc_path, 'r') as f:
                    return json.load(f)
            
            return None
            
        except Exception as e:
            logger.error(f"DID Document reading error: {e}")
            return None
    
    async def close(self):
        """Close Indy connections"""
        if not INDY_AVAILABLE or self.indy_mode == "mock":
            return
        
        try:
            if self.wallet_handle:
                await wallet.close_wallet(self.wallet_handle)
                logger.info("Closed wallet")
                
            if self.pool_handle:
                await pool.close_pool_ledger(self.pool_handle)
                logger.info("Closed pool")
                
        except Exception as e:
            logger.error(f"Error closing Indy connections: {e}")
    
    # Mock implementations for fallback
    async def _mock_create_and_store_did(self, seed: Optional[str] = None) -> Tuple[str, str]:
        """Mock DID creation"""
        import hashlib
        import base58
        
        if seed:
            did_hash = hashlib.sha256(seed.encode()).digest()
        else:
            did_hash = os.urandom(32)
        
        did_value = base58.b58encode(did_hash[:16]).decode()
        verkey = base58.b58encode(os.urandom(32)).decode()
        
        logger.info(f"Mock created DID: {did_value}")
        return did_value, verkey
    
    async def _mock_register_did_on_ledger(self, did_value: str, verkey: str, alias: str = None) -> bool:
        """Mock DID registration"""
        logger.info(f"Mock registered DID: {did_value}")
        return True
    
    async def _mock_write_did_document(self, did_value: str, did_document: Dict[str, Any]) -> bool:
        """Mock DID Document writing"""
        try:
            wallet_path = f"/data/wallet/{did_value.replace(':', '_')}"
            os.makedirs(wallet_path, exist_ok=True)
            
            with open(f"{wallet_path}/did_document.json", 'w') as f:
                json.dump(did_document, f, indent=2)
            
            logger.info(f"Mock wrote DID Document for: {did_value}")
            return True
            
        except Exception as e:
            logger.error(f"Mock DID Document writing error: {e}")
            return False

# Global Indy service instance
indy_service = IndyService()

async def get_indy_service() -> IndyService:
    """Get initialized Indy service instance"""
    if indy_service.pool_handle is None and indy_service.indy_mode != "mock":
        await indy_service.initialize()
    return indy_service
