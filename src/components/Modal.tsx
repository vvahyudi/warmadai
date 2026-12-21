import { X } from "lucide-react";
import { type ReactNode, useEffect } from "react";
import { createPortal } from "react-dom";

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
			className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-5 backdrop-blur-xs"
			role="dialog"
			aria-modal="true"
			aria-labelledby="warmadai-modal-title"
		>
			<button
				type="button"
				aria-label="Tutup dialog"
				className="fixed inset-0 h-full w-full cursor-default bg-transparent"
				onClick={onClose}
			/>
			<div
				className={`relative z-10 flex flex-col overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-2xl ${widthClass}`}
			>
				<div className="flex shrink-0 items-start justify-between gap-4 border-b border-[var(--border-default)] px-5 py-4">
					<div className="min-w-0">
						<h2
							id="warmadai-modal-title"
							className="text-lg font-bold tracking-tight text-[var(--ink-primary)]"
						>
							{title}
						</h2>
						{subtitle ? (
							<p className="mt-0.5 text-sm text-[var(--ink-muted)]">
								{subtitle}
							</p>
						) : null}
					</div>
					<button
						type="button"
						onClick={onClose}
						aria-label="Tutup dialog"
						className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[var(--border-default)] text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
					>
						<X className="h-5 w-5" aria-hidden="true" />
					</button>
				</div>

				<div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>

				{footer ? (
					<div className="flex shrink-0 flex-wrap items-center justify-end gap-2.5 border-t border-[var(--border-default)] bg-[var(--bg-subtle)] px-5 py-3.5">
						{footer}
					</div>
				) : null}
			</div>
		</div>,
		document.body,
	);
}
