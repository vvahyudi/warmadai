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
	square = false,
	className,
	type = "button",
	...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
	variant?:
		| "primary"
		| "accent"
		| "secondary"
		| "ghost"
		| "danger"
		| "dangerSolid";
	size?: "sm" | "md" | "lg";
	square?: boolean;
}) {
	const variantClasses = {
		primary: "mui-btn-primary",
		accent: "mui-btn-accent",
		secondary: "",
		ghost: "mui-btn-quiet",
		danger: "mui-btn-danger",
		dangerSolid: "mui-btn-danger-solid",
	}[variant];

	const sizeClasses = {
		sm: "mui-btn-sm",
		md: "mui-btn-md",
		lg: "mui-btn-lg",
	}[size];

	return (
		<button
			type={type}
			className={cn(
				"mui-btn",
				sizeClasses,
				variantClasses,
				square && "mui-btn-square",
				className,
			)}
			{...props}
		/>
	);
}

export function Card({
	variant = "lifted",
	className,
	children,
}: {
	variant?: "lifted" | "flat" | "tray" | "interactive";
	className?: string;
	children: ReactNode;
}) {
	const variantClasses = {
		lifted: "mui-sheet",
		flat: "mui-sheet mui-sheet-flat",
		tray: "mui-tray",
		interactive: "mui-sheet mui-sheet-interactive",
	}[variant];

	return <div className={cn(variantClasses, "p-4", className)}>{children}</div>;
}

export function StatusBadge({
	tone = "neutral",
	dot = false,
	className,
	children,
}: {
	tone?: "neutral" | "profit" | "warn" | "danger" | "info" | "ink";
	dot?: boolean;
	className?: string;
	children: ReactNode;
}) {
	const tones = {
		neutral: "",
		profit: "mui-badge-profit",
		warn: "mui-badge-warn",
		danger: "mui-badge-danger",
		info: "mui-badge-info",
		ink: "mui-badge-ink",
	}[tone];

	return (
		<span className={cn("mui-badge", tones, dot && "mui-badge-dot", className)}>
			{children}
		</span>
	);
}

export function AlertBanner({
	tone = "neutral",
	role = "status",
	className,
	children,
}: {
	tone?: "neutral" | "profit" | "warn" | "danger" | "info";
	role?: "status" | "alert";
	className?: string;
	children: ReactNode;
}) {
	const tones = {
		neutral: "",
		profit: "mui-alert-profit",
		warn: "mui-alert-warn",
		danger: "mui-alert-danger",
		info: "mui-alert-info",
	}[tone];

	return (
		<div role={role} className={cn("mui-alert", tones, className)}>
			{children}
		</div>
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
				className="text-[0.8125rem] font-semibold text-[var(--mui-text-strong)]"
			>
				{children}
			</label>
			{hint ? (
				<span className="text-xs text-[var(--mui-text-muted)]">{hint}</span>
			) : null}
		</div>
	);
}

export const inputClass = "mui-input";
export const checkboxClass = "mui-checkbox";
export const tableClass = "mui-table";

export function LoadingPanel({ label }: { label: string }) {
	return (
		<output
			aria-live="polite"
			className="mui-sheet flex min-h-40 flex-col items-center justify-center gap-3 p-6 text-center"
		>
			<div className="mui-spinner" aria-hidden="true" />
			<p className="text-sm font-medium text-[var(--mui-text-muted)]">
				{label}
			</p>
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
		<div role="alert" className="mui-alert mui-alert-danger items-center">
			<div className="flex items-start gap-2.5">
				<AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
				<div>
					<p className="text-sm font-bold">Gagal memuat data</p>
					<p className="text-sm text-[var(--mui-text-strong)]">{message}</p>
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
		<div className="mui-tray flex flex-col items-center justify-center gap-2 px-5 py-10 text-center">
			<p className="text-base font-bold tracking-tight text-[var(--mui-text-strong)]">
				{title}
			</p>
			<p className="max-w-md text-sm text-[var(--mui-text-muted)]">
				{description}
			</p>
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
			className={cn(
				"mui-btn mui-btn-sm whitespace-nowrap",
				compact && "mui-btn-square",
			)}
		>
			{isDark ? (
				<Sun className="h-4 w-4 text-[var(--mui-warning)]" aria-hidden="true" />
			) : (
				<Moon
					className="h-4 w-4 text-[var(--mui-text-strong)]"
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
