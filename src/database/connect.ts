import chalk from "chalk";
import mongoose from "mongoose";

import { config } from "../config.ts";

export async function connectDatabase(): Promise<void> {
  try {
    await mongoose.connect(config.mongoUri, {
      serverSelectionTimeoutMS: 5_000,
    });
    console.log(chalk.green("Database connected"));
  } catch (error) {
    console.error(chalk.red("Database connection failed:"), error);
    process.exit(1);
  }
}
