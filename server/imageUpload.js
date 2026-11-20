
import multer from "multer";
import { cloudinary } from "./cloudinary.js";

const MAX_FILE_SIZE = 8 * 1024 * 1024; // 8 MB

const ALLOWED_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
];

// Receive one image in memory, without saving it locally.
export const receiveJewelryImage = multer({
  storage: multer.memoryStorage(),

  limits: {
    fileSize: MAX_FILE_SIZE,
    files: 1,
    fields: 0,
  },

  fileFilter(req, file, callback) {
    if (!ALLOWED_TYPES.includes(file.mimetype)) {
      return callback(
        new Error("Only JPG, PNG, or WebP images are allowed.")
      );
    }

    callback(null, true);
  },
}).single("image");

// Verify the actual image signature, not just its MIME type.
function isValidImage(file) {
  const buffer = file?.buffer;

  if (!buffer || buffer.length < 12) {
    return false;
  }

  if (file.mimetype === "image/jpeg") {
    return (
      buffer[0] === 0xff &&
      buffer[1] === 0xd8 &&
      buffer[2] === 0xff
    );
  }

  if (file.mimetype === "image/png") {
    return (
      buffer.subarray(0, 8).equals(
        Buffer.from([
          137, 80, 78, 71, 13, 10, 26, 10,
        ])
      )
    );
  }

  if (file.mimetype === "image/webp") {
    return (
      buffer.toString("ascii", 0, 4) === "RIFF" &&
      buffer.toString("ascii", 8, 12) === "WEBP"
    );
  }

  return false;
}

// Upload a validated image to Cloudinary.
export function uploadJewelryImage(file) {
  if (!isValidImage(file)) {
    throw new Error("Invalid image file.");
  }

  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder: "noa-fine-jewelry/products",
        resource_type: "image",
        allowed_formats: ["jpg", "png", "webp"],
      },
      (error, result) => {
        if (error) {
          return reject(error);
        }

        if (!result?.secure_url || !result?.public_id) {
          return reject(
            new Error("Cloudinary did not return an image URL.")
          );
        }

        resolve({
          imageUrl: result.secure_url,
          publicId: result.public_id,
        });
      }
    );

    uploadStream.on("error", reject);
    uploadStream.end(file.buffer);
  });
}
