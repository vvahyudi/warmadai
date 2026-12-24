import { useQuery } from "@tanstack/react-query";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { Button as UiButton } from "@ui-sdk/react/button";
import { Delete, KeyRound, ShieldCheck, Store } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
	Button,
	Card,
	cn,
	ErrorPanel,
	LoadingPanel,
	StatusBadge,
	ThemeSwitch,
} from "#/components/ui";
import {
	getSessionFn,
	listLoginProfilesFn,
	loginPinFn,
} from "#/server/fn/auth.fn";

export const Route = createFileRoute("/login")({
	beforeLoad: async () => {
		const session = await getSessionFn();
		if (session) {
			throw redirect({
				to: session.role === "JURAGAN" ? "/juragan" : "/kasir",
			});
		}
	},
	component: LoginPage,
});

function getShortProfileName(displayName: string): string {
	return displayName.replace(/\s*\([^)]*\)\s*/g, "").trim() || displayName;
}

function LoginPage() {
	const navigate = useNavigate();
	const [selectedUsername, setSelectedUsername] = useState<string>("");
	const [pin, setPin] = useState<string>("");
	const [errorMsg, setErrorMsg] = useState<string | null>(null);
	const [isSubmitting, setIsSubmitting] = useState(false);

	const { data, isLoading, error, refetch } = useQuery({
		queryKey: ["auth", "login-profiles"],
		queryFn: () => listLoginProfilesFn(),
		staleTime: 0,
	});

	useEffect(() => {
		if (!selectedUsername && data?.profiles && data.profiles.length > 0) {
			setSelectedUsername(data.profiles[0].username);
		}
	}, [data, selectedUsername]);

	const handleSubmit = useCallback(
		async (pinValue: string) => {
			if (!selectedUsername || pinValue.length !== 6 || isSubmitting) {
				return;
			}
			setIsSubmitting(true);
			setErrorMsg(null);
			try {
				const session = await loginPinFn({
					data: { username: selectedUsername, pin: pinValue },
				});
				await navigate({
					to: session.role === "JURAGAN" ? "/juragan" : "/kasir",
				});
			} catch (err) {
				setErrorMsg(
					err instanceof Error ? err.message : "PIN salah atau gagal masuk.",
				);
				setPin("");
			} finally {
				setIsSubmitting(false);
			}
		},
		[isSubmitting, navigate, selectedUsername],
	);

	const appendDigit = useCallback(
		(digit: string) => {
			if (isSubmitting) return;
			setErrorMsg(null);
			setPin((prev) => {
				if (prev.length >= 6) return prev;
				const next = prev + digit;
				if (next.length === 6) {
					void handleSubmit(next);
				}
				return next;
			});
		},
		[handleSubmit, isSubmitting],
	);

	const backspace = useCallback(() => {
		if (isSubmitting) return;
		setPin((prev) => prev.slice(0, -1));
	}, [isSubmitting]);

	useEffect(() => {
		const onKeyDown = (e: KeyboardEvent) => {
			if (e.key >= "0" && e.key <= "9") {
				appendDigit(e.key);
			} else if (e.key === "Backspace") {
				backspace();
			} else if (e.key === "Enter" && pin.length === 6) {
				void handleSubmit(pin);
			}
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [appendDigit, backspace, handleSubmit, pin]);

	const profiles = data?.profiles ?? [];
	const selectedProfile = profiles.find((p) => p.username === selectedUsername);

	const selectProfile = (username: string) => {
		setSelectedUsername(username);
		setPin("");
		setErrorMsg(null);
	};

	return (
		<div className="flex min-h-dvh flex-col bg-transparent">
			<header className="mui-navbar px-3 py-2.5 sm:px-4 sm:py-3">
				<div className="mx-auto flex max-w-4xl items-center justify-between gap-2.5">
					<div className="flex min-w-0 items-center gap-2.5">
						<div className="mui-brand-mark h-9 w-9 shrink-0 text-sm">W</div>
						<div className="min-w-0">
							<p className="truncate text-sm font-bold tracking-tight text-[var(--mui-text-strong)] sm:text-base">
								WARMADAI
							</p>
							<p className="truncate text-xs text-[var(--mui-text-muted)]">
								{data?.storeName ?? "POS & Buku Kas Warung Madura 24 Jam"}
							</p>
						</div>
					</div>
					<ThemeSwitch />
				</div>
			</header>

			<main className="mx-auto flex w-full max-w-4xl flex-1 items-start justify-center px-3 py-3 sm:px-4 md:items-center md:py-8">
				{isLoading ? (
					<div className="w-full max-w-md py-6">
						<LoadingPanel label="Memuat daftar profil penjaga dan juragan..." />
					</div>
				) : error ? (
					<div className="w-full max-w-md py-6">
						<ErrorPanel
							message={
								error instanceof Error ? error.message : "Koneksi bermasalah"
							}
							onRetry={() => void refetch()}
						/>
					</div>
				) : (
					<div className="grid w-full grid-cols-1 gap-4 md:grid-cols-12 md:gap-6">
						<Card className="hidden flex-col justify-between gap-5 p-5 md:col-span-5 md:flex">
							<div>
								<h1 className="text-xl font-bold tracking-tight text-[var(--mui-text-strong)]">
									Pilih Profil Tugas
								</h1>
								<p className="mt-1 text-sm text-[var(--mui-text-muted)]">
									Setiap shift, penjualan, dan bon pribadi tercatat atas nama
									akun yang masuk.
								</p>

								<div className="mt-4 flex flex-col gap-2">
									{profiles.map((profile) => {
										const active = profile.username === selectedUsername;
										return (
											<UiButton
												key={profile.id}
												type="button"
												onClick={() => selectProfile(profile.username)}
												aria-pressed={active}
												className={cn(
													"mui-sheet-interactive flex min-h-14 w-full items-center justify-between gap-3 rounded-[calc(var(--mui-radius-control-lg)*var(--corner-scale))] px-3.5 py-2.5 text-left",
													active
														? "bg-[var(--mui-surface-raised)] shadow-[inset_0_1px_0_var(--mui-highlight),0_0_0_1.5px_var(--mui-primary),0_4px_12px_-4px_rgba(124,58,237,0.28)]"
														: "bg-[var(--mui-surface-tray)] shadow-[inset_0_0_0_var(--mui-contour-width)_var(--mui-line-contour)] hover:bg-[var(--mui-surface-raised)]",
												)}
											>
												<div className="min-w-0">
													<p className="truncate text-sm font-bold text-[var(--mui-text-strong)]">
														{profile.displayName}
													</p>
													<p className="text-xs text-[var(--mui-text-muted)]">
														@{profile.username}
													</p>
												</div>
												<StatusBadge
													tone={profile.role === "JURAGAN" ? "ink" : "neutral"}
												>
													{profile.role === "JURAGAN" ? (
														<ShieldCheck
															className="h-3.5 w-3.5"
															aria-hidden="true"
														/>
													) : (
														<Store className="h-3.5 w-3.5" aria-hidden="true" />
													)}
													{profile.role === "JURAGAN" ? "Juragan" : "Penjaga"}
												</StatusBadge>
											</UiButton>
										);
									})}
								</div>
							</div>

							{import.meta.env.DEV ? (
								<div className="mui-well p-3 text-xs text-[var(--mui-text-muted)]">
									<p className="font-semibold text-[var(--mui-text-strong)]">
										PIN Awal Mode Pengembangan
									</p>
									<p className="font-num mt-1">
										Juragan: 123456 | Rohman: 111111 | Fajar: 222222
									</p>
								</div>
							) : null}
						</Card>

						<Card className="mx-auto flex w-full max-w-md flex-col justify-between gap-3.5 p-4 sm:p-5 md:col-span-7 md:max-w-none md:gap-5 md:p-6">
							<div className="space-y-3 md:hidden">
								<div className="flex items-center justify-between gap-2">
									<h1 className="text-sm font-bold text-[var(--mui-text-strong)]">
										Pilih Akun
									</h1>
									{selectedProfile ? (
										<StatusBadge
											tone={
												selectedProfile.role === "JURAGAN" ? "ink" : "neutral"
											}
										>
											{selectedProfile.role === "JURAGAN" ? (
												<ShieldCheck className="h-3 w-3" aria-hidden="true" />
											) : (
												<Store className="h-3 w-3" aria-hidden="true" />
											)}
											{selectedProfile.role === "JURAGAN"
												? "Juragan"
												: "Penjaga"}
										</StatusBadge>
									) : null}
								</div>

								<div
									className={cn(
										"mui-tray p-1",
										profiles.length <= 3
											? "grid grid-cols-3 gap-1"
											: "no-scrollbar flex gap-1 overflow-x-auto",
									)}
								>
									{profiles.map((profile) => {
										const active = profile.username === selectedUsername;
										return (
											<UiButton
												key={profile.id}
												type="button"
												onClick={() => selectProfile(profile.username)}
												aria-pressed={active}
												className={cn(
													"flex min-h-12 flex-col items-center justify-center rounded-[calc(var(--mui-radius-control-sm)*var(--corner-scale))] px-2 py-1.5 text-center transition-all",
													profiles.length > 3 ? "min-w-28 shrink-0" : "min-w-0",
													active
														? "bg-[var(--mui-surface-raised)] text-[var(--mui-primary-text)] shadow-[var(--mui-shadow-raised)]"
														: "bg-transparent text-[var(--mui-text-muted)] hover:text-[var(--mui-text-strong)]",
												)}
											>
												<span className="w-full truncate text-xs font-bold leading-tight">
													{getShortProfileName(profile.displayName)}
												</span>
												<span className="mt-0.5 text-[11px] leading-tight opacity-80">
													{profile.role === "JURAGAN" ? "Juragan" : "Penjaga"}
												</span>
											</UiButton>
										);
									})}
								</div>
							</div>

							<div className="border-t border-[var(--mui-line-hair)] pt-3 md:border-t-0 md:pt-0">
								<div className="flex items-center justify-between gap-2">
									<div className="min-w-0">
										<h2 className="text-base font-bold tracking-tight text-[var(--mui-text-strong)] md:text-lg">
											Masukkan PIN 6 Digit
										</h2>
										<p className="truncate text-xs text-[var(--mui-text-muted)] md:text-sm">
											Akun aktif:{" "}
											<strong className="text-[var(--mui-text-strong)]">
												{selectedProfile?.displayName ?? "-"}
											</strong>
										</p>
									</div>
									<span className="mui-well inline-flex h-10 w-10 shrink-0 items-center justify-center text-[var(--mui-primary-text)]">
										<KeyRound className="h-4 w-4" aria-hidden="true" />
									</span>
								</div>

								<output
									className="mt-4 flex justify-center gap-2 sm:gap-2.5 md:mt-5"
									aria-label={`PIN terisi ${pin.length} dari 6 digit`}
								>
									{[0, 1, 2, 3, 4, 5].map((slot) => {
										const filled = slot < pin.length;
										return (
											<div
												key={slot}
												className={cn(
													"mui-otp-slot font-num h-12 w-10 text-xl font-bold sm:h-13 sm:w-12",
													filled ? "mui-otp-slot-filled" : "text-transparent",
												)}
											>
												{filled ? "•" : "0"}
											</div>
										);
									})}
								</output>

								{errorMsg ? (
									<div
										role="alert"
										className="mui-alert mui-alert-danger mt-3 py-2.5 text-xs font-medium sm:text-sm"
									>
										{errorMsg}
									</div>
								) : null}

								<div className="mt-4 grid grid-cols-3 gap-2 md:mt-5 md:gap-2.5">
									{["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
										<UiButton
											key={d}
											type="button"
											disabled={isSubmitting}
											onClick={() => appendDigit(d)}
											className="mui-keypad-key font-num min-h-12 text-lg font-bold md:min-h-14 md:text-xl"
										>
											{d}
										</UiButton>
									))}
									<UiButton
										type="button"
										disabled={isSubmitting}
										onClick={() => setPin("")}
										className="mui-keypad-key mui-keypad-key-quiet min-h-12 text-xs font-semibold md:min-h-14 md:text-sm"
									>
										Hapus
									</UiButton>
									<UiButton
										type="button"
										disabled={isSubmitting}
										onClick={() => appendDigit("0")}
										className="mui-keypad-key font-num min-h-12 text-lg font-bold md:min-h-14 md:text-xl"
									>
										0
									</UiButton>
									<UiButton
										type="button"
										disabled={isSubmitting}
										onClick={backspace}
										aria-label="Hapus satu digit terakhir"
										className="mui-keypad-key mui-keypad-key-quiet min-h-12 md:min-h-14"
									>
										<Delete className="h-5 w-5" aria-hidden="true" />
									</UiButton>
								</div>
							</div>

							<div className="space-y-2">
								<Button
									variant="primary"
									size="lg"
									className="w-full"
									disabled={pin.length !== 6 || isSubmitting}
									onClick={() => void handleSubmit(pin)}
								>
									{isSubmitting ? "Memeriksa PIN..." : "Masuk Sekarang"}
								</Button>

								{import.meta.env.DEV ? (
									<p className="font-num text-center text-[11px] text-[var(--mui-text-muted)] md:hidden">
										Dev PIN: Juragan 123456 | Rohman 111111 | Fajar 222222
									</p>
								) : null}
							</div>
						</Card>
					</div>
				)}
			</main>
		</div>
	);
}
