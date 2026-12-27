import https from 'https';
import { v2 as cloudinary } from 'cloudinary';
import { env } from './env';

if (env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET) {
  cloudinary.config({
    cloud_name: env.CLOUDINARY_CLOUD_NAME,
    api_key: env.CLOUDINARY_API_KEY,
    api_secret: env.CLOUDINARY_API_SECRET,
    secure: true,
  });
}

export const isCloudinaryConfigured = Boolean(
  env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET,
);

// Node's default agent drops a connection that takes over 5 seconds and gives each address only
// 250 ms, too short for a slow line to Cloudinary's US servers. The SDK's own 60 s limit still applies.
export const cloudinaryAgent = new https.Agent({ autoSelectFamilyAttemptTimeout: 3000 });

export { cloudinary };
