import type { Metadata } from "next";
import { IphoneSimulatorWorkbench } from "@/components/mobile-preview/IphoneSimulatorWorkbench";

export const metadata: Metadata = {
  title: "UTT-Smart | Giả lập App iOS trên PC",
  description: "Chạy và kiểm thử giao diện app iPhone UTT-Smart 1:1 trực tiếp trên máy tính Windows.",
};

export default function MobilePreviewPage() {
  return <IphoneSimulatorWorkbench />;
}
