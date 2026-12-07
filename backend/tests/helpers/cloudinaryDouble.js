// Cloudinary double for jest.mock: uploads return an https URL, deletes succeed.
// It loads nothing else, so it is safe to use inside a jest.mock factory.
module.exports = () => ({
  isCloudinaryConfigured: true,
  cloudinary: {
    uploader: {
      upload_stream: jest.fn((options, callback) => ({
        end: () =>
          callback(null, {
            secure_url: `https://res.cloudinary.com/test/image/upload/${options.public_id}.webp`,
            public_id: `lawscan/avatars/${options.public_id}`,
          }),
      })),
      destroy: jest.fn().mockResolvedValue({ result: 'ok' }),
    },
  },
});

