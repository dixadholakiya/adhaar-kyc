const express = require('express');
const router = express.Router();

/* GET home page. */
router.get('/', function(req, res, next) {
  res.render('index', { 
    title: 'Indian Government DID Services',
    subtitle: 'Digital Identity Platform for Citizens',
    currentDID: req.session.currentDID || null
  });
});

/* GET dashboard page for authenticated users */
router.get('/dashboard', function(req, res, next) {
  if (!req.session.currentDID) {
    return res.redirect('/');
  }
  
  res.render('dashboard', {
    title: 'Dashboard - Indian Government DID Services',
    currentDID: req.session.currentDID
  });
});

/* POST logout */
router.post('/logout', function(req, res, next) {
  req.session.destroy((err) => {
    if (err) {
      console.error('Session destruction error:', err);
    }
    res.redirect('/');
  });
});

module.exports = router;
