import PinterestTrends from "@/components/PinterestTrends";
import { PageHeader } from "@/components/ui";

export default function PinterestPage() {
  return (
    <div>
      <PageHeader
        title="Từ khoá trên Pinterest"
        description="% tăng tìm kiếm trên Pinterest Mỹ của từ khoá áo: người dùng Pinterest tìm ý tưởng quà và trang trí vài tuần trước khi mua."
      />
      <PinterestTrends />
    </div>
  );
}
