import { Schema, model, models, type InferSchemaType } from "mongoose";

const spotSchema = new Schema(
  {
    title: { type: String, required: true, trim: true },
    description: { type: String, required: true },
    category: {
      type: String,
      enum: ["abandoned-building", "ruins", "viewpoint", "hidden-gem", "other"],
      required: true,
    },
    accessStatus: {
      type: String,
      enum: ["public", "private-no-trespass", "ambiguous", "permission-required"],
      required: true,
    },
    lat: { type: Number, required: true, min: -90, max: 90 },
    lng: { type: Number, required: true, min: -180, max: 180 },
    status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending" },
    submittedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true },
);

export type Spot = InferSchemaType<typeof spotSchema>;

export const SpotModel = models.Spot ?? model("Spot", spotSchema);
