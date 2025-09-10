const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const path = require('path');
const axios = require('axios');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;
const API_BASE = process.env.API_BASE || 'http://localhost:8081';

// Security middleware
app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            styleSrc: ["'self'", "'unsafe-inline'"],
            scriptSrc: ["'self'", "'unsafe-inline'"],
            imgSrc: ["'self'", "data:", "https:"],
            connectSrc: ["'self'", "http://localhost:8081", "http://localhost:8082"]
        }
    }
}));

// CORS middleware
app.use(cors());

// Body parsing middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Static files
app.use('/static', express.static(path.join(__dirname, 'public')));

// API proxy routes
app.get('/api/*', async (req, res) => {
    try {
        const response = await axios.get(`${API_BASE}${req.path}`, {
            params: req.query
        });
        res.json(response.data);
    } catch (error) {
        console.error('API Error:', error.message);
        res.status(error.response?.status || 500).json({
            error: error.response?.data || { message: 'API Error' }
        });
    }
});

app.post('/api/*', async (req, res) => {
    try {
        const response = await axios.post(`${API_BASE}${req.path}`, req.body, {
            params: req.query,
            headers: { 'Content-Type': 'application/json' }
        });
        res.json(response.data);
    } catch (error) {
        console.error('API Error:', error.message);
        res.status(error.response?.status || 500).json({
            error: error.response?.data || { message: 'API Error' }
        });
    }
});

// Direct API proxy routes (without /api prefix)
app.post('/register', async (req, res) => {
    try {
        const response = await axios.post(`${API_BASE}/register`, req.body, {
            headers: { 'Content-Type': 'application/json' }
        });
        res.json(response.data);
    } catch (error) {
        console.error('Registration Error:', error.message);
        res.status(error.response?.status || 500).json({
            error: error.response?.data || { message: 'Registration failed' }
        });
    }
});

app.get('/citizen/:did', async (req, res) => {
    try {
        const response = await axios.get(`${API_BASE}/citizen/${req.params.did}`);
        res.json(response.data);
    } catch (error) {
        console.error('Citizen lookup Error:', error.message);
        res.status(error.response?.status || 500).json({
            error: error.response?.data || { message: 'Citizen not found' }
        });
    }
});

app.get('/services', async (req, res) => {
    try {
        const response = await axios.get(`${API_BASE}/services`);
        res.json(response.data);
    } catch (error) {
        console.error('Services Error:', error.message);
        res.status(error.response?.status || 500).json({
            error: error.response?.data || { message: 'Failed to load services' }
        });
    }
});

app.post('/request-service', async (req, res) => {
    try {
        const response = await axios.post(`${API_BASE}/request-service`, req.body, {
            params: req.query,
            headers: { 'Content-Type': 'application/json' }
        });
        res.json(response.data);
    } catch (error) {
        console.error('Service Request Error:', error.message);
        res.status(error.response?.status || 500).json({
            error: error.response?.data || { message: 'Service request failed' }
        });
    }
});

// Serve the main HTML file
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'views', 'index.html'));
});

// Health check
app.get('/health', (req, res) => {
    res.json({ 
        status: 'healthy', 
        service: 'Citizen Portal Frontend',
        timestamp: new Date().toISOString()
    });
});

// Error handling middleware
app.use((err, req, res, next) => {
    console.error(err.stack);
    res.status(500).json({ error: 'Something went wrong!' });
});

// 404 handler
app.use((req, res) => {
    res.status(404).json({ error: 'Route not found' });
});

app.listen(PORT, '0.0.0.0', () => {
    console.log(`🇮🇳 Citizen Portal Frontend running on port ${PORT}`);
    console.log(`📡 API Backend: ${API_BASE}`);
    console.log(`🌐 Frontend: http://localhost:${PORT}`);
});
