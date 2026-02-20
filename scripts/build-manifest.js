#!/usr/bin/env node

/**
 * Build Teams manifest.zip for production or staging
 * Usage: node scripts/build-manifest.js [production|staging] [staging-url]
 * 
 * Example:
 *   node scripts/build-manifest.js staging blue-field-082fa2903.6.azurestaticapps.net
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ENV = process.argv[2] || 'production';
let STAGING_URL = process.argv[3];

// Production URLs
const PROD_URL = 'happy-river-07a308303.6.azurestaticapps.net';
const PROD_FULL_URL = `https://${PROD_URL}`;

// Staging URLs - if not provided, try to use environment variable
if (ENV === 'staging' && !STAGING_URL) {
  STAGING_URL = process.env.STAGING_URL;
  if (!STAGING_URL) {
    console.error('Error: Staging URL is required for staging builds');
    console.error('Usage: node scripts/build-manifest.js staging <staging-url>');
    console.error('   or: STAGING_URL=<url> node scripts/build-manifest.js staging');
    console.error('Example: node scripts/build-manifest.js staging blue-field-082fa2903.6.azurestaticapps.net');
    process.exit(1);
  }
}

const BASE_URL = ENV === 'staging' ? STAGING_URL : PROD_URL;
const FULL_URL = ENV === 'staging' ? `https://${STAGING_URL}` : PROD_FULL_URL;

const manifestPath = path.join(__dirname, '../manifest/manifest.json');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

// Update manifest with environment-specific URLs
manifest.developer.websiteUrl = FULL_URL;
manifest.developer.privacyUrl = `${FULL_URL}/privacy`;
manifest.developer.termsOfUseUrl = `${FULL_URL}/terms`;
manifest.staticTabs[0].contentUrl = FULL_URL;
manifest.validDomains = [BASE_URL];
// Teams requires the resource URL to match the domain where the app is hosted
// For staging, we must use staging domain even though Azure AD only has one Application ID URI
// The staging resource URL needs to be added as an identifier URI in Azure AD manifest
manifest.webApplicationInfo.resource = `api://${BASE_URL}/6bb14c2a-2b70-47bb-95fc-7df2b8e1fcc2`;

// Update version or add suffix for staging
if (ENV === 'staging') {
  // Use a different ID for staging so it can coexist with production
  manifest.id = '086eb4be-4f5a-4346-adf9-a371a79506bc'; // Changed last character from 'b' to 'c'
  manifest.version = '1.0.6'; // Use a different version number (must be valid semver format)
  manifest.name.short = `${manifest.name.short} (Staging)`;
  manifest.packageName = 'com.akixi.teamsdeskbooking.staging';
}

// Write updated manifest to temp file, then copy to manifest.json for zip
const tempManifestPath = path.join(__dirname, '../manifest/manifest-temp.json');
fs.writeFileSync(tempManifestPath, JSON.stringify(manifest, null, 2));

// Create zip file
const manifestDir = path.join(__dirname, '../manifest');
const zipFileName = `TeamsDeskBooking-${ENV}.zip`;
const zipPath = path.join(manifestDir, zipFileName);

// Remove old zip if exists
if (fs.existsSync(zipPath)) {
  fs.unlinkSync(zipPath);
}

console.log(`\nBuilding ${ENV} manifest...`);
console.log(`Base URL: ${BASE_URL}`);
console.log(`Full URL: ${FULL_URL}`);
if (ENV === 'staging') {
  console.log(`App ID: ${manifest.id}`);
  console.log(`Package Name: ${manifest.packageName}`);
}
console.log('');

// Create zip (works on Windows with PowerShell or with zip command on Unix)
try {
  // Copy temp manifest to manifest.json for the zip
  const manifestForZip = path.join(manifestDir, 'manifest.json');
  fs.copyFileSync(tempManifestPath, manifestForZip);
  
  if (process.platform === 'win32') {
    // Windows: Use PowerShell Compress-Archive
    execSync(
      `powershell -Command "Set-Location '${manifestDir}'; Compress-Archive -Path manifest.json,color.png,outline.png -DestinationPath '${zipFileName}' -Force"`,
      { stdio: 'inherit' }
    );
  } else {
    // Unix/Mac: Use zip command
    execSync(
      `cd ${manifestDir} && zip -r ${zipFileName} manifest.json color.png outline.png`,
      { stdio: 'inherit' }
    );
  }
  
  // Clean up temp files
  fs.unlinkSync(manifestForZip);
  fs.unlinkSync(tempManifestPath);
  
  console.log(`\n✅ Success! Created ${zipPath}`);
  console.log(`\nYou can now upload this file to Teams Developer Portal for ${ENV} testing.\n`);
} catch (error) {
  console.error('Error creating zip file:', error.message);
  // Clean up temp files on error
  const manifestForZip = path.join(manifestDir, 'manifest.json');
  if (fs.existsSync(manifestForZip)) fs.unlinkSync(manifestForZip);
  if (fs.existsSync(tempManifestPath)) fs.unlinkSync(tempManifestPath);
  console.error('\nManual steps:');
  console.error('1. Copy manifest-temp.json to manifest.json temporarily');
  console.error('2. Zip manifest.json, color.png, and outline.png');
  console.error('3. Restore original manifest.json');
  process.exit(1);
}

