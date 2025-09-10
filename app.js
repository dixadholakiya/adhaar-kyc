const express = require('express');
const path = require('path');
const cookieParser = require('cookie-parser');
const logger = require('morgan');
const session = require('express-session');
const FileStore = require('session-file-store')(session);
const cors = require('cors');
const helmet = require('helmet');
require('dotenv').config();

// Import route handlers
const indexRouter = require('./routes/index');
const citizenRouter = require('./routes/citizen');
const governmentRouter = require('./routes/government');
const didRouter = require('./routes/did');
const credentialsRouter = require('./routes/credentials');

const app = express();

// Security middleware
app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            styleSrc: ["'self'", "'unsafe-inline'", "https://cdn.jsdelivr.net"],
            scriptSrc: ["'self'", "'unsafe-inline'", "https://cdn.jsdelivr.net"],
            imgSrc: ["'self'", "data:", "https:"],
            connectSrc: ["'self'"],
            fontSrc: ["'self'", "https://cdn.jsdelivr.net"]
        }
    }
}));

// CORS configuration for Indian government domains
app.use(cors({
    origin: [
        'http://localhost:3000',
        'http://localhost:3001', 
        'http://localhost:3002',
        'https://digital.india.gov.in',
        'https://uidai.gov.in'
    ],
    credentials: true
}));

// View engine setup
app.set('views', path.join(__dirname, 'views'));
app.set('view engine', 'ejs');

// Middleware setup
app.use(logger('combined'));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));

// Session configuration
app.use(session({
    store: new FileStore({
        path: './sessions',
        ttl: 86400, // 24 hours
        retries: 3
    }),
    secret: process.env.SESSION_SECRET || 'indian-gov-did-services-secret',
    resave: false,
    saveUninitialized: false,
    cookie: {
        secure: process.env.NODE_ENV === 'production',
        httpOnly: true,
        maxAge: 24 * 60 * 60 * 1000 // 24 hours
    }
}));

// Initialize agent configuration middleware
app.use((req, res, next) => {
    // Set agent configuration based on environment
    req.agentConfig = {
        name: process.env.AGENT_NAME || 'Indian Government DID Service',
        endpoint: process.env.PUBLIC_DID_ENDPOINT || 'localhost:3000',
        walletConfig: {
            id: process.env.WALLET_ID || 'indian_gov_wallet',
            storage_type: 'default'
        },
        walletCredentials: {
            key: process.env.WALLET_KEY || 'indian_gov_wallet_key'
        },
        poolName: process.env.POOL_NAME || 'sandbox',
        genesisPath: process.env.GENESIS_PATH || './pool_genesis.txn'
    };
    
    // Set theme and branding
    res.locals.theme = {
        primaryColor: '#FF9933', // Indian flag saffron
        secondaryColor: '#138808', // Indian flag green
        accentColor: '#000080', // Navy blue (Ashoka Chakra)
        backgroundColor: '#FFFFFF',
        textColor: '#000000'
    };
    
    res.locals.branding = {
        title: 'Digital India - DID Services',
        subtitle: 'Secure Digital Identity for Citizens',
        logo: '/images/digital-india-logo.png',
        emblem: '/images/india-emblem.png'
    };
    
    next();
});

// Route handlers
app.use('/', indexRouter);
app.use('/citizen', citizenRouter);
app.use('/government', governmentRouter);
app.use('/did', didRouter);
app.use('/credentials', credentialsRouter);

// Health check endpoint
app.get('/health', (req, res) => {
    res.json({
        status: 'healthy',
        service: 'Indian Government DID Services',
        version: '1.0.0',
        timestamp: new Date().toISOString(),
        agent: req.agentConfig.name
    });
});

// API documentation endpoint
app.get('/api-docs', (req, res) => {
    res.json({
        name: 'Indian Government DID Services API',
        version: '1.0.0',
        description: 'RESTful API for Digital Identity services using Hyperledger Indy and Ring-LWE cryptography',
        endpoints: {
            citizen: {
                register: 'POST /citizen/register',
                profile: 'GET /citizen/profile',
                credentials: 'GET /citizen/credentials'
            },
            government: {
                services: 'GET /government/services',
                approvals: 'GET /government/approvals',
                issue_credential: 'POST /government/issue-credential'
            },
            did: {
                create: 'POST /did/create',
                resolve: 'GET /did/resolve/:did',
                verify: 'POST /did/verify'
            },
            credentials: {
                request: 'POST /credentials/request',
                verify: 'POST /credentials/verify',
                revoke: 'POST /credentials/revoke'
            }
        },
        security: {
            authentication: 'Session-based with Indy cryptographic proofs',
            authorization: 'Role-based access control (Citizen/Government Officer)',
            encryption: 'Ring-LWE quantum-resistant cryptography'
        }
    });
});

// Error handler
app.use((err, req, res, next) => {
    // Set locals, only providing error in development
    res.locals.message = err.message;
    res.locals.error = req.app.get('env') === 'development' ? err : {};
    
    console.error('Application Error:', err);
    
    // Render the error page
    res.status(err.status || 500);
    res.render('error', {
        title: 'Error - Indian Government DID Services',
        error: res.locals.error
    });
});

// 404 handler
app.use((req, res) => {
    res.status(404).render('404', {
        title: '404 - Page Not Found',
        url: req.originalUrl
    });
});

module.exports = app;
