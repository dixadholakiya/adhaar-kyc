#!/bin/bash

# Create project directory structure
mkdir -p {citizen-portal,government-portal,shared-services,indy-network,crypto-services,ledger-services}

# Citizen Portal structure
mkdir -p citizen-portal/{backend,frontend,wallet}
mkdir -p citizen-portal/backend/{app,models,services,utils}
mkdir -p citizen-portal/frontend/{src,public,components}

# Government Portal structure  
mkdir -p government-portal/{backend,frontend}
mkdir -p government-portal/backend/{app,models,services,utils}
mkdir -p government-portal/frontend/{src,public,components}

# Shared Services structure
mkdir -p shared-services/{ring-lwe,indy-client,did-resolver,vc-handler}

# Ledger Services structure
mkdir -p ledger-services/{indy-pool,services-ledger,approval-ledger}

# Crypto Services structure
mkdir -p crypto-services/{ring-lwe-impl,key-manager}

echo "Project structure created successfully!"
