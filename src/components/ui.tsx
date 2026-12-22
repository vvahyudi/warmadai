import { clsx } from "clsx";
import { AlertCircle, Moon, RefreshCw, Sun } from "lucide-react";
import {
	type ButtonHTMLAttributes,
	type ReactNode,
	useEffect,
	useState,
} from "react";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: Array<string | false | null | undefined>) {
	return twMerge(clsx(inputs));
}

export function Button({
	variant = "primary",
	size = "md",
	className,
	type = "button",
	...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
	variant?: "primary" | "accent" | "secondary" | "ghost" | "danger";
	size?: "sm" | "md" | "lg";
}) {
	const variantClasses = {
		primary:
			"[background:var(--gradient-brand)] text-white hover:[background:var(--gradient-brand-hover)] border border-transparent shadow-[var(--shadow-brand)]",
		accent:
			"[background:var(--gradient-profit)] text-white hover:[background:var(--gradient-profit-hover)] border border-transparent shadow-[var(--shadow-profit)]",
		secondary:
			"bg-[var(--bg-surface)] text-[var(--ink-primary)] border border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]",
		ghost:
			"bg-transparent text-[var(--ink-primary)] border border-transparent hover:bg-[var(--bg-subtle)]",
		danger:
			"bg-[var(--danger-bg)] text-[var(--danger-text)] border border-[var(--brand-primary)] hover:opacity-90",
	}[variant];

	const sizeClasses = {
		sm: "min-h-11 px-3 py-2 text-sm font-semibold rounded-xl",
		md: "min-h-11 px-4 py-2.5 text-sm font-semibold rounded-xl",
		lg: "min-h-13 px-5 py-3 text-base font-bold rounded-xl",
	}[size];

	return (
		<button
			type={type}
			className={cn(
				"inline-flex items-center justify-center gap-2 transition-colors active:scale-[0.99]",
				variantClasses,
				sizeClasses,
				className,
			)}
			{...props}
		/>
	);
}

export function Card({
	className,
	children,
}: {
	className?: string;
	children: ReactNode;
}) {
	return (
		<div
			className={cn(
				"rounded-2xl border border-[var(--border-default)] [background:var(--pastel-card)] p-4 shadow-[var(--shadow-soft)]",
				className,
			)}
		>
			{children}
		</div>
	);
}

export function StatusBadge({
	tone = "neutral",
	children,
}: {
	tone?: "neutral" | "profit" | "warn" | "danger";
	children: ReactNode;
}) {
	const tones = {
		neutral:
			"bg-[var(--bg-subtle)] text-[var(--ink-primary)] border-[var(--border-default)]",
		profit:
			"bg-[var(--accent-tint)] text-[var(--accent-profit-text)] border-[var(--accent-profit)]/40",
		warn: "bg-[var(--warn-bg)] text-[var(--warn-text)] border-[var(--warn-border)]",
		danger:
			"bg-[var(--danger-bg)] text-[var(--danger-text)] border-[var(--brand-primary)]/40",
	}[tone];

	return (
		<span
			className={cn(
				"inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-semibold",
				tones,
			)}
		>
			{children}
		</span>
	);
}

export function FieldLabel({
	htmlFor,
	children,
	hint,
}: {
	htmlFor: string;
	children: ReactNode;
	hint?: string;
}) {
	return (
		<div className="mb-1.5 flex items-baseline justify-between gap-2">
			<label
				htmlFor={htmlFor}
				className="text-sm font-semibold text-[var(--ink-primary)]"
			>
				{children}
			</label>
			{hint ? (
				<span className="text-xs text-[var(--ink-muted)]">{hint}</span>
			) : null}
		</div>
	);
}

export const inputClass =
	"w-full min-h-11 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]";

export function LoadingPanel({ label }: { label: string }) {
	return (
		<output
			aria-live="polite"
			className="flex min-h-40 flex-col items-center justify-center gap-3 rounded-[10px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-6 text-center"
		>
			<div className="h-7 w-7 animate-spin rounded-full border-2 border-[var(--border-default)] border-t-[var(--brand-primary)]" />
			<p className="text-sm font-medium text-[var(--ink-muted)]">{label}</p>
		</output>
	);
}

export function ErrorPanel({
	message,
	onRetry,
}: {
	message: string;
	onRetry?: () => void;
}) {
	return (
		<div
			role="alert"
			className="flex flex-col items-start justify-between gap-3 rounded-[10px] border border-[var(--brand-primary)] bg-[var(--danger-bg)] p-4 sm:flex-row sm:items-center"
		>
			<div className="flex items-start gap-2.5">
				<AlertCircle
					className="mt-0.5 h-5 w-5 shrink-0 text-[var(--danger-text)]"
					aria-hidden="true"
				/>
				<div>
					<p className="text-sm font-bold text-[var(--danger-text)]">
						Gagal memuat data
					</p>
					<p className="text-sm text-[var(--ink-primary)]">{message}</p>
				</div>
			</div>
			{onRetry ? (
				<Button variant="secondary" size="sm" onClick={onRetry}>
					<RefreshCw className="h-4 w-4" aria-hidden="true" />
					Coba lagi
				</Button>
			) : null}
		</div>
	);
}

export function EmptyPanel({
	title,
	description,
	action,
}: {
	title: string;
	description: string;
	action?: ReactNode;
}) {
	return (
		<div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-[var(--border-strong)] [background:var(--pastel-rose-wash)]/55 px-5 py-10 text-center">
			<p className="text-base font-bold text-[var(--ink-primary)]">{title}</p>
			<p className="max-w-md text-sm text-[var(--ink-muted)]">{description}</p>
			{action ? <div className="mt-2">{action}</div> : null}
		</div>
	);
}

export function ThemeSwitch({ compact = false }: { compact?: boolean }) {
	const [isDark, setIsDark] = useState(false);

	useEffect(() => {
		setIsDark(document.documentElement.classList.contains("dark"));
	}, []);

	const toggle = () => {
		const nextDark = !isDark;
		setIsDark(nextDark);
		const root = document.documentElement;
		root.classList.remove("light", "dark");
		root.classList.add(nextDark ? "dark" : "light");
		root.style.colorScheme = nextDark ? "dark" : "light";
		window.localStorage.setItem("warmadai_theme", nextDark ? "dark" : "light");
	};

	return (
		<button
			type="button"
			onClick={toggle}
			aria-label={isDark ? "Ubah ke tema siang" : "Ubah ke tema shift malam"}
			className="inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-sm font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
		>
			{isDark ? (
				<Sun className="h-4 w-4 text-[var(--warn-text)]" aria-hidden="true" />
			) : (
				<Moon
					className="h-4 w-4 text-[var(--ink-primary)]"
					aria-hidden="true"
				/>
			)}
			{!compact ? (
				<span className="hidden sm:inline">
					{isDark ? "Tema Siang" : "Shift Malam"}
				</span>
			) : null}
		</button>
	);
}
