const express = require('express');
const router = express.Router();

/* GET government portal page */
router.get('/', function(req, res, next) {
  res.render('government/index', {
    title: 'Government Portal - Digital India'
  });
});

/* GET services management page */
router.get('/services', function(req, res, next) {
  res.render('government/services', {
    title: 'Services Management - Government Portal'
  });
});

/* GET approvals page */
router.get('/approvals', function(req, res, next) {
  res.render('government/approvals', {
    title: 'Citizen Approvals - Government Portal'
  });
});

module.exports = router;
