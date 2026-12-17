import test from 'node:test';
import assert from 'node:assert/strict';

import { STORAGE_LIMITS, validateClientFile } from '../src/services/storageService.js';
import { mapCommunitySummary } from '../src/services/communityService.js';

test('Phase 15E: community logo and banner validation enforces 5 MB and image MIME rules', () => {
  assert.equal(STORAGE_LIMITS.COMMUNITY_LOGO.maxBytes, 5 * 1024 * 1024);
  assert.equal(STORAGE_LIMITS.COMMUNITY_BANNER.maxBytes, 5 * 1024 * 1024);

  const validLogo = { name: 'logo.png', type: 'image/png', size: 1024 };
  const validBanner = { name: 'banner.webp', type: 'image/webp', size: 2048 };
  assert.equal(validateClientFile(validLogo, 'COMMUNITY_LOGO'), '');
  assert.equal(validateClientFile(validBanner, 'COMMUNITY_BANNER'), '');

  const oversizedBanner = {
    name: 'huge.jpg',
    type: 'image/jpeg',
    size: 6 * 1024 * 1024,
  };
  assert.match(validateClientFile(oversizedBanner, 'COMMUNITY_BANNER'), /5 MB/);

  const invalidType = { name: 'script.exe', type: 'application/x-msdownload', size: 512 };
  assert.match(validateClientFile(invalidType, 'COMMUNITY_LOGO'), /Unsupported file type/);
});

test('Phase 15E: mapCommunitySummary preserves uploaded storage paths and legacy/external URLs', () => {
  const mappedUploaded = mapCommunitySummary({
    id: 'c-1',
    name: 'AWS SBG',
    logoUrl: 'https://proj.supabase.co/storage/v1/object/public/vistara-public/community-logos/u1/abc.webp',
    logoStoragePath: 'community-logos/u1/abc.webp',
    bannerUrl: 'https://proj.supabase.co/storage/v1/object/public/vistara-public/community-banners/u1/def.webp',
    bannerStoragePath: 'community-banners/u1/def.webp',
  });

  assert.equal(
    mappedUploaded.logo,
    'https://proj.supabase.co/storage/v1/object/public/vistara-public/community-logos/u1/abc.webp'
  );
  assert.equal(mappedUploaded.logoStoragePath, 'community-logos/u1/abc.webp');
  assert.equal(
    mappedUploaded.banner,
    'https://proj.supabase.co/storage/v1/object/public/vistara-public/community-banners/u1/def.webp'
  );
  assert.equal(mappedUploaded.bannerStoragePath, 'community-banners/u1/def.webp');

  const mappedLegacy = mapCommunitySummary({
    id: 'c-2',
    name: 'Robotics Club',
    logoUrl: '/images/project-campus-pulse.webp',
    bannerUrl: null,
  });
  assert.equal(mappedLegacy.logo, '/images/project-campus-pulse.webp');
  assert.equal(mappedLegacy.logoStoragePath, '');
  assert.equal(mappedLegacy.banner, '');
  assert.equal(mappedLegacy.bannerStoragePath, '');
});
