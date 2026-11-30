"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Bookmark,
  Copy,
  Ellipsis,
  Layers,
  Pencil,
  Scale,
  Share2,
  SlidersHorizontal,
  Trash2,
  TrendingUp,
} from "lucide-react";

import {
  Button,
  Checkbox,
  Chip,
  ConfirmDialog,
  CopyButton,
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  ErrorState,
  Field,
  FilterChip,
  IconButton,
  Input,
  LoadMore,
  Popover,
  PopoverContent,
  PopoverTrigger,
  RadioGroup,
  ResponsiveDialog,
  ResponsiveDialogBody,
  ResponsiveDialogClose,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogFooter,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
  ResponsiveDialogTrigger,
  SegmentedControl,
  Select,
  Sheet,
  SheetBody,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
  Slider,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  toast,
  Tooltip,
} from "@/components/ui";

const PERIODS = ["1D", "1W", "1M", "3M", "6M", "YTD", "1Y", "5Y", "ALL"].map((p) => ({
  value: p,
  label: p,
}));

const REBALANCE = [
  { value: "none", label: "Never", description: "Buy and hold; weights drift." },
  { value: "monthly", label: "Monthly" },
  { value: "quarterly", label: "Quarterly" },
  { value: "annual", label: "Annually" },
];

const WEIGHTING = [
  {
    value: "equal",
    label: "Equal weight",
    description: "Every company gets the same share.",
    icon: <Scale />,
  },
  {
    value: "custom",
    label: "Custom weight",
    description: "You set each percentage yourself.",
    icon: <SlidersHorizontal />,
  },
  {
    value: "market_cap",
    label: "Market cap",
    description: "Bigger companies weigh more.",
    icon: <Layers />,
  },
];

export function FormDemos() {
  const [name, setName] = useState("The AI Revolution");
  const [weight, setWeight] = useState(12.5);
  const [method, setMethod] = useState("equal");
  const [isPublic, setIsPublic] = useState(true);
  return (
    <div className="grid gap-x-10 gap-y-8 lg:grid-cols-2">
      <div className="flex flex-col gap-6">
        <Field label="Index name" hint="Up to 60 characters. You can change it later.">
          <Input value={name} onChange={(event) => setName(event.target.value)} maxLength={60} />
        </Field>
        <Field label="Custom link" error="That link is already taken. Try another.">
          <Input defaultValue="ai-revolution" leading={<span className="text-sm">/i/</span>} />
        </Field>
        <Field label="Short description" optional>
          <Textarea
            autoGrow
            rows={2}
            maxLength={160}
            showCount
            defaultValue="Companies building or benefiting from artificial intelligence."
          />
        </Field>
        <Field label="Rebalancing" hint="When weights are reset to their targets.">
          <Select defaultValue="quarterly" options={REBALANCE} />
        </Field>
        <Field label="Disabled field">
          <Input disabled defaultValue="Not editable after publishing" />
        </Field>
      </div>
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-2.5">
          <span className="text-ink text-sm font-medium">Weighting method</span>
          <RadioGroup
            aria-label="Weighting method"
            variant="card"
            value={method}
            onValueChange={setMethod}
            options={WEIGHTING}
          />
        </div>
        <Field label={`Weight of Apple — ${weight.toFixed(1)}%`}>
          <Slider
            min={0}
            max={40}
            step={0.5}
            value={weight}
            onValueChange={setWeight}
            formatValue={(v) => `${v}%`}
          />
        </Field>
        <Switch
          trailing
          label="Public index"
          description="Anyone can find, follow and duplicate it."
          checked={isPublic}
          onCheckedChange={setIsPublic}
        />
        <div className="flex flex-col gap-3">
          <Checkbox defaultChecked label="Notify me about new followers" />
          <Checkbox
            label="Notify me about comments"
            description="Replies to your own comments are always sent."
          />
          <Checkbox checked="indeterminate" label="Select all companies" />
          <Checkbox disabled label="Unavailable option" />
        </div>
        <RadioGroup
          aria-label="Default return type"
          defaultValue="total"
          options={[
            {
              value: "total",
              label: "Total return",
              description: "Includes reinvested dividends.",
            },
            { value: "price", label: "Price return" },
          ]}
        />
      </div>
    </div>
  );
}

export function SegmentedDemos() {
  const [period, setPeriod] = useState("1Y");
  const [returnType, setReturnType] = useState("total");
  return (
    <div className="flex flex-col items-start gap-4">
      <SegmentedControl
        aria-label="Period"
        fullWidth
        value={period}
        onValueChange={setPeriod}
        options={PERIODS}
        className="max-w-md"
      />
      <SegmentedControl
        aria-label="Return type"
        size="sm"
        value={returnType}
        onValueChange={setReturnType}
        options={[
          { value: "total", label: "Total return" },
          { value: "price", label: "Price return" },
        ]}
      />
    </div>
  );
}

export function TabsDemos() {
  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <Tabs defaultValue="holdings">
        <TabsList aria-label="Index sections">
          <TabsTrigger value="holdings" count={24}>
            Holdings
          </TabsTrigger>
          <TabsTrigger value="performance">Performance</TabsTrigger>
          <TabsTrigger value="about">About</TabsTrigger>
          <TabsTrigger value="disabled" disabled>
            Disabled
          </TabsTrigger>
        </TabsList>
        <TabsContent value="holdings" className="text-ink-secondary text-sm">
          Underline tabs for the sections of a page.
        </TabsContent>
        <TabsContent value="performance" className="text-ink-secondary text-sm">
          Arrow keys move between tabs.
        </TabsContent>
        <TabsContent value="about" className="text-ink-secondary text-sm">
          Each panel is labelled by its tab.
        </TabsContent>
      </Tabs>
      <Tabs defaultValue="created">
        <TabsList variant="segmented" aria-label="Library view">
          <TabsTrigger value="created">Created</TabsTrigger>
          <TabsTrigger value="following">Following</TabsTrigger>
          <TabsTrigger value="saved">Saved</TabsTrigger>
        </TabsList>
        <TabsContent value="created" className="text-ink-secondary text-sm">
          Segmented tabs for switching between views of one list.
        </TabsContent>
        <TabsContent value="following" className="text-ink-secondary text-sm">
          Indices you follow.
        </TabsContent>
        <TabsContent value="saved" className="text-ink-secondary text-sm">
          Indices you saved.
        </TabsContent>
      </Tabs>
    </div>
  );
}

export function ChipDemos() {
  const [tags, setTags] = useState(["semiconductors", "cloud", "robotics"]);
  const [filters, setFilters] = useState<Record<string, boolean>>({ Technology: true });
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        {["Technology", "Energy", "Healthcare", "Consumer"].map((label, i) => (
          <FilterChip
            key={label}
            pressed={Boolean(filters[label])}
            onPressedChange={(pressed) => setFilters((f) => ({ ...f, [label]: pressed }))}
            count={[128, 64, 41, 37][i]}
          >
            {label}
          </FilterChip>
        ))}
        <FilterChip disabled>Disabled</FilterChip>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {tags.map((tag) => (
          <Chip key={tag} onRemove={() => setTags((all) => all.filter((t) => t !== tag))}>
            {tag}
          </Chip>
        ))}
        <Chip icon={<TrendingUp />}>Static chip</Chip>
        {tags.length < 3 ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setTags(["semiconductors", "cloud", "robotics"])}
          >
            Reset tags
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function wait(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

export function OverlayDemos() {
  const [showBenchmark, setShowBenchmark] = useState(true);
  return (
    <div className="flex flex-wrap gap-3">
      <Dialog>
        <DialogTrigger asChild>
          <Button variant="outline">Dialog</Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rename collection</DialogTitle>
            <DialogDescription>
              Collections group indices you want to keep together.
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            <Field label="Name">
              <Input defaultValue="Long-term ideas" />
            </Field>
          </DialogBody>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="ghost">Cancel</Button>
            </DialogClose>
            <DialogClose asChild>
              <Button>Save</Button>
            </DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Sheet>
        <SheetTrigger asChild>
          <Button variant="outline" leadingIcon={<SlidersHorizontal />}>
            Sheet
          </Button>
        </SheetTrigger>
        <SheetContent side="right">
          <SheetHeader>
            <SheetTitle>Filters</SheetTitle>
            <SheetDescription>Narrow the list of indices.</SheetDescription>
          </SheetHeader>
          <SheetBody className="flex flex-col gap-5">
            <Checkbox defaultChecked label="Only indices with a live track record" />
            <Checkbox label="Editor's picks" />
            <Field label="Minimum number of companies">
              <Input type="number" inputMode="numeric" defaultValue={10} className="w-28" />
            </Field>
          </SheetBody>
          <SheetFooter>
            <SheetClose asChild>
              <Button fullWidth>Show results</Button>
            </SheetClose>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <ResponsiveDialog>
        <ResponsiveDialogTrigger asChild>
          <Button variant="outline" leadingIcon={<Share2 />}>
            Responsive dialog
          </Button>
        </ResponsiveDialogTrigger>
        <ResponsiveDialogContent>
          <ResponsiveDialogHeader>
            <ResponsiveDialogTitle>Share this index</ResponsiveDialogTitle>
            <ResponsiveDialogDescription>
              A bottom sheet on phones, a centred dialog on larger screens.
            </ResponsiveDialogDescription>
          </ResponsiveDialogHeader>
          <ResponsiveDialogBody>
            <Field label="Link">
              <Input readOnly defaultValue="indexator.example/i/ai-revolution" />
            </Field>
          </ResponsiveDialogBody>
          <ResponsiveDialogFooter>
            <ResponsiveDialogClose asChild>
              <Button variant="ghost">Done</Button>
            </ResponsiveDialogClose>
            <CopyButton
              variant="primary"
              value="https://indexator.example/i/ai-revolution"
              label="Copy link"
            />
          </ResponsiveDialogFooter>
        </ResponsiveDialogContent>
      </ResponsiveDialog>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" trailingIcon={<Ellipsis />}>
            Menu
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuLabel>Index</DropdownMenuLabel>
          <DropdownMenuItem onSelect={() => toast("Opened the editor")}>
            <Pencil />
            Edit
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href="/dev/styleguide#overlays">
              <Copy />
              Duplicate
            </Link>
          </DropdownMenuItem>
          <DropdownMenuCheckboxItem checked={showBenchmark} onCheckedChange={setShowBenchmark}>
            Show benchmark
          </DropdownMenuCheckboxItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            destructive
            onSelect={() => toast.error("Nothing was deleted — this is a demo")}
          >
            <Trash2 />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Popover>
        <PopoverTrigger asChild>
          <Button variant="outline">Popover</Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="flex flex-col gap-2">
          <p className="text-ink font-medium">How weights are rounded</p>
          <p className="text-ink-secondary">
            Displayed weights use the largest-remainder method, so they always add up to exactly
            100%.
          </p>
          <Link href="/about/methodology" className="link self-start">
            Methodology
          </Link>
        </PopoverContent>
      </Popover>

      <Tooltip content="Save to your library">
        <IconButton aria-label="Save index" variant="outline">
          <Bookmark />
        </IconButton>
      </Tooltip>

      <ConfirmDialog
        trigger={<Button variant="danger">Confirm dialog</Button>}
        tone="danger"
        title="Delete “The AI Revolution”?"
        description="Its history, comments and followers will be lost. This cannot be undone."
        confirmLabel="Delete index"
        onConfirm={async () => {
          await wait(900);
          toast.success("Demo only — nothing was deleted");
        }}
      />
    </div>
  );
}

export function ToastDemos() {
  return (
    <div className="flex flex-wrap gap-3">
      <Button variant="secondary" onClick={() => toast("Saved to your library")}>
        Message
      </Button>
      <Button
        variant="secondary"
        onClick={() =>
          toast.success("Index published", { description: "It is now visible on your profile." })
        }
      >
        Success
      </Button>
      <Button variant="secondary" onClick={() => toast.error("Weights must add up to 100%")}>
        Error
      </Button>
      <Button
        variant="secondary"
        onClick={() =>
          toast.promise(wait(1200), {
            loading: "Recalculating…",
            success: "Index recalculated",
            error: "Could not recalculate",
          })
        }
      >
        Promise
      </Button>
    </div>
  );
}

export function ButtonStateDemos() {
  const [loading, setLoading] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button
        loading={loading}
        onClick={async () => {
          setLoading(true);
          await wait(1400);
          setLoading(false);
        }}
      >
        Click to load
      </Button>
      <Button loading>Saving</Button>
      <Button variant="outline" loading>
        Saving
      </Button>
      <CopyButton value="https://indexator.example/i/ai-revolution" label="Copy link" />
      <CopyButton iconOnly value="AAPL.XNAS" label="Copy symbol" variant="ghost" />
    </div>
  );
}

export function FeedbackDemos() {
  const [count, setCount] = useState(24);
  const [pending, setPending] = useState(false);
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <ErrorState framed body="We could not load this chart." onRetry={() => toast("Retrying…")} />
      <div className="border-line-strong flex items-center justify-center rounded-xl border border-dashed p-8">
        {count < 96 ? (
          <LoadMore
            shown={count}
            total={96}
            loading={pending}
            onClick={async () => {
              setPending(true);
              await wait(700);
              setCount((c) => c + 24);
              setPending(false);
            }}
          />
        ) : (
          <Button variant="ghost" onClick={() => setCount(24)}>
            All 96 shown — reset
          </Button>
        )}
      </div>
    </div>
  );
}
