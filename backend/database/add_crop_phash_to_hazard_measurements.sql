-- Whole-photo perceptual hash (services/perceptualHash.js) for each
-- measurement's source photo, used by duplicateComplaintService.js's
-- visual-similarity check: a same-category, in-radius candidate whose most
-- recent photo hashes very differently from the new submission is unlikely
-- to be the same real-world hazard.
ALTER TABLE hazard_measurements
  ADD COLUMN IF NOT EXISTS crop_phash TEXT;
