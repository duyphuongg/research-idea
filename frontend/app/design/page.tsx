"use client";

import { useState } from "react";
import Sparkline from "@/components/Sparkline";
import IpBadge from "@/components/IpBadge";
import { CARD_CLASS, PerDay, SignalPill } from "@/components/SignalCard";
import {
  Button,
  ButtonLink,
  Card,
  Checkbox,
  Delta,
  EmptyState,
  FilterChip,
  FilterPanel,
  FilterRow,
  Hint,
  Meter,
  MetricGrid,
  InkDot,
  Notice,
  PageHeader,
  Section,
  Select,
  SourceChip,
  StatTile,
  StatusBadge,
  Tabs,
} from "@/components/ui";
import type { CalendarPhase, ScanStatus, SignalStatus } from "@/lib/api";
import { SOURCE_INK } from "@/lib/sources";

const COLORS = [
  { token: "paper", hex: "#F3F3F3", use: "nền trang" },
  { token: "sheet", hex: "#FFFFFF", use: "thẻ, bảng, panel, thanh menu" },
  { token: "ink", hex: "#1F2328", use: "chữ chính" },
  { token: "ink-2", hex: "#6B7280", use: "chữ phụ" },
  { token: "rule", hex: "#E5E7EB", use: "viền 1px" },
  { token: "cyan", hex: "#2563EB", use: "màu nhấn xanh: menu đang chọn, nút chính, link (tên cũ; mới dùng accent)" },
  { token: "magenta", hex: "#DB2777", use: "Pinterest" },
  { token: "yellow", hex: "#D97706", use: "cảnh báo, Google" },
  { token: "go", hex: "#16A34A", use: "tăng, ok" },
  { token: "stop", hex: "#DC2626", use: "giảm, lỗi" },
];

const SWATCH: Record<string, string> = {
  paper: "bg-paper",
  sheet: "bg-sheet",
  ink: "bg-ink",
  "ink-2": "bg-ink-2",
  rule: "bg-rule",
  cyan: "bg-cyan",
  magenta: "bg-magenta",
  yellow: "bg-yellow",
  go: "bg-go",
  stop: "bg-stop",
};

const SCAN: ScanStatus[] = ["ok", "partial", "failed", "running"];
const SIGNAL: SignalStatus[] = ["super_breakout", "steady_grower", "graduated", "calibrating", "normal", "gone"];
const PHASE: CalendarPhase[] = ["upcoming", "design", "launch", "push", "cutoff", "peak", "after"];

type Tab = "signals" | "all" | "calibrating";

// P5 table pieces, same classes the pages use.
const TH = "px-3 py-2 text-xs font-medium text-ink-2";
const TD = "px-3 py-2.5";

export default function DesignPage() {
  const [tab, setTab] = useState<Tab>("signals");
  const [checked, setChecked] = useState(true);
  const [chips, setChips] = useState(["shop", "keyword"]);

  return (
    <div className="space-y-8">
      <PageHeader
        title="Bảng giao diện"
        description="Mọi token và component dùng chung (components/ui). Trang này không nằm trong menu."
        meta="Mẫu trang: Mẫu Etsy đang lên (/signals)"
        actions={
          <>
            <Button variant="secondary">Xuất CSV</Button>
            <Button variant="primary">Quét ngay</Button>
          </>
        }
      />

      <Section title="Màu (tokens)" aside={<span className="font-mono">@theme · app/globals.css</span>}>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {COLORS.map((c) => (
            <Card key={c.token} padded={false} className="overflow-hidden">
              <div className={`h-14 border-b border-rule ${SWATCH[c.token]}`} />
              <div className="p-2.5">
                <p className="font-semibold">{c.token}</p>
                <p className="font-mono text-xs text-ink-2">{c.hex}</p>
                <p className="text-xs text-ink-2">{c.use}</p>
              </div>
            </Card>
          ))}
        </div>
      </Section>

      <Section title="Chữ">
        <Card className="space-y-4">
          <div>
            <p className="text-xs font-medium text-ink-2">Nhãn nhỏ · Inter 12px 500, viết thường</p>
            <p className="text-xl font-semibold tracking-tight">Tiêu đề trang — 20px Inter 600</p>
            <p className="text-[18px] font-semibold">Tiêu đề section — 18px Inter 600</p>
            <p>Văn bản giao diện 14px: Theo dõi, Quét ngay, Ẩn sản phẩm có bản quyền.</p>
            <p className="text-xs text-ink-2">Chữ nhỏ 12px, ink-2 cho thông tin phụ.</p>
          </div>
          <div className="flex flex-wrap items-baseline gap-6">
            <span className="font-mono text-2xl font-semibold leading-none tracking-tight">87.4</span>
            <span className="font-mono">07/10/2026 · 1,234 (font-mono = Inter, số đều cột)</span>
            <code className="text-xs">code · IBM Plex Mono</code>
          </div>
        </Card>
      </Section>

      <Section title="Thanh điểm" aside="Meter value 0..1 · size sm|md">
        <Card className="grid gap-3 sm:grid-cols-2">
          {[0, 0.12, 0.35, 0.5, 0.74, 0.96].map((v) => (
            <div key={v} className="flex items-center gap-4">
              <span className="w-10 font-mono text-xs text-ink-2">{v}</span>
              <Meter value={v} label={String(Math.round(v * 100))} />
              <Meter value={v} size="sm" />
            </div>
          ))}
          <div className="flex items-center gap-4">
            <span className="w-10 font-mono text-xs text-ink-2">null</span>
            <Meter value={null} />
          </div>
        </Card>
      </Section>

      <Section title="Nguồn & mực">
        <Card className="flex flex-wrap items-center gap-2">
          {Object.keys(SOURCE_INK).map((s) => (
            <SourceChip key={s} source={s} />
          ))}
          <span className="ml-2 flex items-center gap-1.5">
            <InkDot ink="cyan" />
            <InkDot ink="magenta" />
            <InkDot ink="yellow" />
            <InkDot ink="ink" />
            <InkDot ink="cyan" shape="square" size={10} />
          </span>
        </Card>
      </Section>

      <Section title="Số liệu">
        <Card className="flex flex-wrap items-center gap-6">
          <Delta value={0.42} />
          <Delta value={-0.18} />
          <Delta value={0} />
          <Delta value={null} />
          <Delta value={12} ratio={false} unit="" />
          <Delta value={-3} ratio={false} unit="" />
          <Sparkline values={[2, 3, 3, 5, 4, 6, 8, 9]} />
          <Sparkline values={[9, 8, 8, 6, 7, 4, 3, 2]} />
          <Sparkline values={[1]} />
        </Card>
      </Section>

      <Section title="Trạng thái">
        <Card className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-28 text-xs font-medium text-ink-2">Quét</span>
            {SCAN.map((s) => (
              <StatusBadge key={s} kind="scan" status={s} />
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-28 text-xs font-medium text-ink-2">Listing</span>
            {SIGNAL.map((s) => (
              <StatusBadge key={s} kind="signal" status={s} />
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-28 text-xs font-medium text-ink-2">Lịch</span>
            {PHASE.map((s) => (
              <StatusBadge key={s} kind="phase" status={s} />
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-28 text-xs font-medium text-ink-2">SignalPill (trên ảnh)</span>
            {SIGNAL.map((s) => (
              <SignalPill key={s} status={s} />
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-28 text-xs font-medium text-ink-2">IP</span>
            <IpBadge level="green" showGreen />
            <IpBadge level="yellow" />
            <IpBadge level="red" />
          </div>
        </Card>
      </Section>

      <Section title="Bộ lọc" aside="FilterPanel · FilterRow · FilterChip (P2)">
        <FilterPanel>
          <FilterRow label="Sản phẩm">
            <Select aria-label="Loại áo" defaultValue="">
              <option value="">Mọi loại áo</option>
              <option value="tshirt">Áo thun</option>
            </Select>
            <Select aria-label="Giá" defaultValue="">
              <option value="">Mọi giá</option>
              <option value="0-20">Dưới $20</option>
            </Select>
          </FilterRow>
          <FilterRow label="Hiển thị">
            <span className="inline-flex items-center gap-1.5">
              <Checkbox label="Ẩn mẫu 🔴 thương hiệu" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
              <Hint term="an_thuong_hieu" />
            </span>
          </FilterRow>
          <FilterRow label="Tag hot">
            {["dog mom", "christmas", "teacher"].map((t) => (
              <span key={t} className="inline-flex items-center gap-1.5 rounded-md border border-rule bg-sheet px-2 py-1 text-xs text-ink">
                #{t}
                <span className="font-mono text-[11px] text-ink-2">12</span>
              </span>
            ))}
          </FilterRow>
          <div className="flex flex-wrap items-center gap-2 border-t border-rule pt-3">
            {chips.includes("shop") && (
              <FilterChip onRemove={() => setChips((c) => c.filter((x) => x !== "shop"))}>
                Shop: <span className="font-medium">ExampleShop</span>
              </FilterChip>
            )}
            {chips.includes("keyword") && (
              <FilterChip onRemove={() => setChips((c) => c.filter((x) => x !== "keyword"))}>
                Từ khoá: <span className="font-medium">dog mom</span>
              </FilterChip>
            )}
            <Button size="sm" variant="ghost" className="ml-auto text-cyan" onClick={() => setChips(["shop", "keyword"])}>
              Bỏ hết lọc
            </Button>
          </div>
        </FilterPanel>
        <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <span className="text-xs text-ink-2">
            Hiển thị <span className="font-mono text-ink">1–30</span> / <span className="font-mono text-ink">506</span> mẫu
          </span>
          <label className="flex items-center gap-2 text-xs text-ink-2">
            Sắp xếp
            <Select aria-label="Sắp xếp" defaultValue="speed">
              <option value="speed">Lưu nhanh nhất</option>
            </Select>
          </label>
        </div>
      </Section>

      <Section title="Số tổng quan" aside="StatTile (P6)">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <StatTile label="Mẫu đang lên" value="128" sub={<Delta value={12} ratio={false} unit="" />} />
          <StatTile label="Mới bứt phá" value="17" sub="hôm nay" />
          <StatTile label="Từ khoá tăng" value="42" href="/trends" sub="Xem tất cả →" />
          <StatTile label="Dữ liệu thiếu" value="—" />
        </div>
      </Section>

      <Section title="Thẻ sản phẩm" aside="CARD_CLASS · SignalPill · MetricGrid (P4)">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5">
          {(["super_breakout", "steady_grower", "calibrating"] as const).map((st, i) => (
            <div key={st} className={CARD_CLASS}>
              <div className="relative flex aspect-[4/5] items-center justify-center bg-paper text-xs text-ink-2">
                Ảnh 4:5
                <span className="absolute left-2 top-2 flex flex-col items-start gap-1">
                  <SignalPill status={st} />
                  {i === 1 && <IpBadge level="yellow" />}
                </span>
              </div>
              <div className="flex flex-1 flex-col gap-1.5 px-3 pb-2 pt-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono text-[13px] font-semibold text-ink">$24.99</span>
                  <span className="min-w-0 truncate text-ink-2">ExampleShop</span>
                </div>
                <p className="line-clamp-2 text-xs leading-4 text-ink">Retro dog mom sweatshirt, funny dog lover gift for her</p>
                <p className="flex items-baseline justify-between">
                  <span className="font-mono text-lg font-semibold text-ink">
                    {[12.4, 5.1, 0.8][i]}
                    <span className="ml-1 font-sans text-[11px] font-normal text-ink-2">lưu/ngày</span>
                  </span>
                  <span className="text-[11px] text-ink-2">{[6, 14, 2][i]} ngày</span>
                </p>
              </div>
              <MetricGrid
                cells={[
                  { label: "Lượt lưu", value: "1.2k", sub: <PerDay delta={44} unit="" /> },
                  { label: "Lượt xem", value: "9.8k", sub: <PerDay delta={585} unit="" /> },
                  { label: "Tỉ lệ lưu", value: i === 2 ? "—" : "3.1%" },
                ]}
              />
            </div>
          ))}
        </div>
      </Section>

      <Section title="Điều khiển">
        <Card className="space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary">Theo dõi</Button>
            <Button variant="secondary">Bỏ lọc</Button>
            <Button variant="ghost">Xem thêm</Button>
            <Button variant="primary" disabled>
              Đang quét…
            </Button>
            <Button variant="primary" size="sm">
              Theo dõi
            </Button>
            <Button variant="secondary" size="sm">
              Ẩn
            </Button>
            <ButtonLink href="/" variant="ghost" size="sm">
              Về Trend Radar →
            </ButtonLink>
          </div>
          <div className="flex flex-wrap items-end gap-4">
            <Select label="Loại áo" defaultValue="tshirt">
              <option value="tshirt">T-shirt</option>
              <option value="sweatshirt">Sweatshirt</option>
              <option value="hoodie">Hoodie</option>
            </Select>
            <Select size="sm" aria-label="Sắp xếp" defaultValue="velocity">
              <option value="velocity">Bán nhanh</option>
              <option value="reviews">Nhiều review</option>
            </Select>
            <Checkbox label="Ẩn sản phẩm có bản quyền" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
          </div>
          <Tabs<Tab>
            label="Trạng thái listing"
            value={tab}
            onChange={setTab}
            items={[
              { value: "signals", label: "Tín hiệu", count: 42 },
              { value: "all", label: "Tất cả", count: 1280 },
              { value: "calibrating", label: "Đang hiệu chỉnh", count: 7 },
            ]}
          />
        </Card>
      </Section>

      <Section title="Thông báo">
        <div className="space-y-2">
          <Notice tone="info" title="Dữ liệu Etsy cập nhật 2 lần/ngày">
            Kết quả có thể chậm hơn vài giờ so với trang gốc.
          </Notice>
          <Notice tone="warn" action={<Button size="sm">Cài đặt</Button>}>
            Etsy: chưa cấu hình API key.
          </Notice>
          <Notice tone="error" title="Lỗi lần quét gần nhất">
            Google xu hướng ngày — 3 giờ trước.
          </Notice>
        </div>
      </Section>

      <Section title="Rỗng, đang tải" aside="EmptyState · khối xương (P8)">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" role="status" aria-label="Ví dụ đang tải">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-lg bg-rule/40" />
          ))}
        </div>
        <EmptyState
          title="Chưa có ngách nào"
          body="Thêm keyword vào watchlist rồi bấm Quét ngay để có dữ liệu đầu tiên."
          action={<ButtonLink href="/settings" variant="primary">Mở Cài đặt</ButtonLink>}
        />
      </Section>

      <Section title="Bảng" aside="P5: cột không vừa điện thoại thì ẩn, giá trị chuyển xuống dưới tên">
        <Card padded={false} className="overflow-hidden">
          <table className="w-full text-left text-sm">
            <thead className="bg-paper/60">
              <tr className="border-b border-rule">
                <th className={`${TH} w-10 text-right max-md:hidden`}>#</th>
                <th className={TH}>Từ khoá</th>
                <th className={TH}>Điểm</th>
                <th className={`${TH} text-right`}>Tăng trưởng</th>
                <th className={`${TH} max-md:hidden`}>Nguồn</th>
                <th className={`${TH} max-md:hidden`}>30 ngày</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rule">
              {[
                { k: "retro halloween", s: 0.87, g: 0.64, src: "etsy", v: [1, 2, 2, 4, 6, 9] },
                { k: "teacher fall", s: 0.62, g: 0.12, src: "google_daily", v: [3, 3, 4, 4, 5, 5] },
                { k: "christmas family", s: 0.41, g: -0.08, src: "google_suggest", v: [6, 5, 5, 4, 4, 3] },
              ].map((r, i) => (
                <tr key={r.k} className="hover:bg-paper/50">
                  <td className={`${TD} text-right font-mono text-ink-2 max-md:hidden`}>{i + 1}</td>
                  <td className={TD}>
                    <span className="font-semibold">{r.k}</span>
                    <span className="mt-1 block md:hidden">
                      <SourceChip source={r.src} />
                    </span>
                  </td>
                  <td className={TD}>
                    <Meter value={r.s} size="sm" label={String(Math.round(r.s * 100))} />
                  </td>
                  <td className={`${TD} text-right`}>
                    <Delta value={r.g} />
                  </td>
                  <td className={`${TD} max-md:hidden`}>
                    <SourceChip source={r.src} />
                  </td>
                  <td className={`${TD} max-md:hidden`}>
                    <Sparkline values={r.v} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </Section>
    </div>
  );
}
