"use strict";
require("dotenv").config();


console.log("Cloud Name:", process.env.CLOUDINARY_CLOUD_NAME);
console.log("API Key:", process.env.CLOUDINARY_API_KEY);
console.log("API Secret Exists:", !!process.env.CLOUDINARY_API_SECRET);


const cloudinary = require("cloudinary").v2;
const { CloudinaryStorage } = require("multer-storage-cloudinary");
const multer = require("multer");

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

const storage = new CloudinaryStorage({
  cloudinary,
  params: async (req, file) => ({
    folder: "campus-connect",
    resource_type: "raw",
    public_id: `${Date.now()}_${file.originalname.replace(/\s+/g, "_")}`,
  }),
});

const upload = multer({
  storage,
  limits: { fileSize: 20 * 1024 * 1024 }
});

module.exports = { cloudinary, upload };