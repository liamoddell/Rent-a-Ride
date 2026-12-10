import "dotenv/config";
import { pathToFileURL } from "node:url";
import bcryptjs from "bcryptjs";
import mongoose from "mongoose";
import User from "../backend/models/userModel.js";
import Vehicle from "../backend/models/vehicleModel.js";

export const DEMO_USER_EMAIL = "demo-user@example.com";
export const DEMO_VENDOR_EMAIL = "demo-vendor@example.com";
export const DEMO_PASSWORD = "demo-password";

const upsertUser = (email, fields) =>
  User.findOneAndUpdate(
    { email },
    {
      $setOnInsert: {
        email,
        password: bcryptjs.hashSync(DEMO_PASSWORD, 10),
        ...fields,
      },
    },
    { upsert: true, new: true }
  );

export const seedDemo = async () => {
  const user = await upsertUser(DEMO_USER_EMAIL, {
    username: "demo-user",
    phoneNumber: "+910000000001",
    isUser: true,
  });
  const vendor = await upsertUser(DEMO_VENDOR_EMAIL, {
    username: "demo-vendor",
    phoneNumber: "+910000000002",
    isVendor: true,
  });
  const vehicle = await Vehicle.findOneAndUpdate(
    { registeration_number: "DEMO-0001" },
    {
      $setOnInsert: {
        registeration_number: "DEMO-0001",
        company: "Maruti Suzuki",
        name: "Swift",
        model: "Swift VXI",
        car_title: "Demo Swift",
        year_made: 2022,
        fuel_type: "petrol",
        seats: 5,
        transmition: "manual",
        car_type: "hatchback",
        price: 2500,
        location: "Kochi",
        district: "Ernakulam",
        isDeleted: "false",
        isAdminAdded: false,
        addedBy: vendor._id.toString(),
        isAdminApproved: true,
        isRejected: false,
      },
    },
    { upsert: true, new: true }
  );
  return {
    userId: user._id.toString(),
    vendorId: vendor._id.toString(),
    vehicleId: vehicle._id.toString(),
  };
};

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await mongoose.connect(process.env.mongo_uri);
  const ids = await seedDemo();
  console.log(`demo user id:    ${ids.userId}`);
  console.log(`demo vendor id:  ${ids.vendorId}`);
  console.log(`demo vehicle id: ${ids.vehicleId}`);
  await mongoose.disconnect();
}
