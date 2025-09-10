const express = require('express');
const router = express.Router();

/* GET citizen portal page */
router.get('/', function(req, res, next) {
  res.render('citizen/index', {
    title: 'Citizen Portal - Digital India',
    currentDID: req.session.currentDID || null
  });
});

/* GET citizen registration page */
router.get('/register', function(req, res, next) {
  res.render('citizen/register', {
    title: 'Citizen Registration - Digital India'
  });
});

/* GET citizen profile page */
router.get('/profile', function(req, res, next) {
  if (!req.session.currentDID) {
    return res.redirect('/citizen/register');
  }
  
  res.render('citizen/profile', {
    title: 'My Profile - Digital India',
    currentDID: req.session.currentDID
  });
});

/* GET citizen services page */
router.get('/services', function(req, res, next) {
  if (!req.session.currentDID) {
    return res.redirect('/citizen/register');
  }
  
  res.render('citizen/services', {
    title: 'Government Services - Digital India',
    currentDID: req.session.currentDID
  });
});

module.exports = router;
