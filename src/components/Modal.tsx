import { X } from "lucide-react";
import { type ReactNode, useEffect, useId } from "react";
import { createPortal } from "react-dom";
import { cn } from "#/components/ui";

interface ModalProps {
	open: boolean;
	onClose: () => void;
	title: string;
	subtitle?: string;
	size?: "md" | "lg" | "landscape";
	footer?: ReactNode;
	children: ReactNode;
}

export function Modal({
	open,
	onClose,
	title,
	subtitle,
	size = "md",
	footer,
	children,
}: ModalProps) {
	const titleId = useId();

	useEffect(() => {
		if (!open) return;
		const onKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") {
				onClose();
			}
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [open, onClose]);

	if (!open || typeof document === "undefined") {
		return null;
	}

	const widthClass =
		size === "landscape"
			? "w-full max-w-4xl lg:max-w-5xl max-h-[90dvh]"
			: size === "lg"
				? "w-full max-w-2xl max-h-[90dvh]"
				: "w-full max-w-lg max-h-[90dvh]";

	return createPortal(
		<div
			className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--mui-surface-scrim)] p-3 backdrop-blur-[3px] sm:p-5"
			role="dialog"
			aria-modal="true"
			aria-labelledby={titleId}
		>
			<button
				type="button"
				aria-label="Tutup dialog"
				className="fixed inset-0 h-full w-full cursor-default bg-transparent"
				onClick={onClose}
			/>
			<div
				className={cn(
					"relative z-10 flex flex-col overflow-hidden rounded-[calc(var(--mui-radius-dialog)*var(--corner-scale))] bg-[var(--mui-surface-floating)] text-[var(--mui-text-body)] shadow-[var(--mui-shadow-overlay)]",
					widthClass,
				)}
			>
				<div className="flex shrink-0 items-start justify-between gap-4 border-b border-[var(--mui-line-hair)] px-5 py-4">
					<div className="min-w-0">
						<h2
							id={titleId}
							className="text-lg font-bold tracking-tight text-[var(--mui-text-strong)]"
						>
							{title}
						</h2>
						{subtitle ? (
							<p className="mt-0.5 text-sm text-[var(--mui-text-muted)]">
								{subtitle}
							</p>
						) : null}
					</div>
					<button
						type="button"
						onClick={onClose}
						aria-label="Tutup dialog"
						className="mui-btn mui-btn-quiet mui-btn-square"
					>
						<X className="h-4 w-4" aria-hidden="true" />
					</button>
				</div>

				<div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>

				{footer ? (
					<div className="flex shrink-0 flex-wrap items-center justify-end gap-2.5 border-t border-[var(--mui-line-hair)] bg-[var(--mui-surface-tray)] px-5 py-3.5">
						{footer}
					</div>
				) : null}
			</div>
		</div>,
		document.body,
	);
}
