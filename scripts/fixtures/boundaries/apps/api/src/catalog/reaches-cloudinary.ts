// Fixture for scripts/lint-deps.test.mjs: only listings may talk to Cloudinary (story 15-01 review: no exemption for catalog).
import { imageHost } from '../common/images/image-host';

export const cloud = imageHost.cloud;
