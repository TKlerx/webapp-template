"use client";

import { Menu, UnstyledButton } from "@mantine/core";
import {
  Activity,
  Bell,
  BookOpen,
  Check,
  Globe,
  HeartPulse,
  KeyRound,
  ListChecks,
  LockKeyhole,
  LogOut,
  RadioTower,
  ShieldCheck,
  UsersRound,
} from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useState, useTransition } from "react";
import { AuthMethod, Role } from "../../../generated/prisma/enums";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { locales, type Locale } from "@/i18n/config";
import type { SessionUser } from "@/lib/auth";
import { withBasePath } from "@/lib/base-path";

const localeLabels: Record<Locale, string> = {
  en: "English",
  de: "Deutsch",
  es: "Español",
  fr: "Français",
  pt: "Português",
};

function getInitials(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "U"
  );
}

function focusLanguageOption(option: HTMLButtonElement | null) {
  option?.focus();
}

export function UserMenu({
  user,
  locale,
}: {
  user: SessionUser;
  locale: string;
}) {
  const t = useTranslations("nav");
  const common = useTranslations("common");
  const auth = useTranslations("auth");
  const [languageMenu, setLanguageMenu] = useState<
    null | "open" | "focus-first"
  >(null);
  const [, startLocaleTransition] = useTransition();

  function switchLocale(nextLocale: string) {
    startLocaleTransition(async () => {
      const response = await fetch(withBasePath("/api/locale"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locale: nextLocale }),
      });

      if (response.ok) {
        window.location.reload();
      }
    });
  }

  const links = [
    ...(user.authMethod !== AuthMethod.SSO
      ? [
          {
            href: "/change-password",
            label: auth("changePassword"),
            icon: LockKeyhole,
          },
        ]
      : []),
    { href: "/settings/tokens", label: t("tokens"), icon: KeyRound },
    { href: "/docs/api", label: t("apiDocs"), icon: BookOpen },
  ];

  const notificationsLink = {
    href: "/admin/notifications",
    label: t("notifications"),
    icon: Bell,
  };
  const adminLinks =
    user.role === Role.PLATFORM_ADMIN
      ? [
          { href: "/users", label: t("users"), icon: UsersRound },
          { href: "/audit-trail", label: t("auditTrail"), icon: ListChecks },
          {
            href: "/background-jobs",
            label: t("backgroundJobs"),
            icon: Activity,
          },
          { href: "/admin/ops", label: t("opsHealth"), icon: HeartPulse },
          notificationsLink,
          {
            href: "/admin/integrations/teams",
            label: t("teamsIntegrations"),
            icon: RadioTower,
          },
          { href: "/admin/tokens", label: t("adminTokens"), icon: ShieldCheck },
        ]
      : user.role === Role.SCOPE_ADMIN
        ? [notificationsLink]
        : [];

  const dropdownClassName =
    "max-w-[calc(100vw-2rem)] border-border bg-popover text-popover-foreground shadow-lg";
  const itemClassName = "hover:bg-secondary focus-visible:bg-secondary";

  return (
    <Menu
      classNames={{ item: itemClassName }}
      onClose={() => setLanguageMenu(null)}
      position="bottom-end"
      returnFocus
      width={256}
      zIndex={60}
    >
      <Menu.Target>
        <UnstyledButton
          aria-label={t("openUserMenu")}
          className="inline-flex size-10 items-center justify-center rounded-full bg-accent text-sm font-semibold text-accent-foreground shadow-sm hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring"
        >
          {getInitials(user.name)}
        </UnstyledButton>
      </Menu.Target>
      <Menu.Dropdown className={dropdownClassName}>
        <Menu.Label>
          <p className="truncate text-sm font-semibold text-popover-foreground">
            {user.name}
          </p>
          <p className="truncate text-xs font-normal text-muted-foreground">
            {user.email}
          </p>
        </Menu.Label>
        <Menu.Divider />
        {links.map(({ href, label, icon: Icon }) => (
          <Menu.Item
            key={href}
            component={Link}
            href={href}
            leftSection={<Icon aria-hidden="true" className="size-4" />}
          >
            {label}
          </Menu.Item>
        ))}
        {adminLinks.length > 0 && <Menu.Divider />}
        {adminLinks.map(({ href, label, icon: Icon }) => (
          <Menu.Item
            key={href}
            component={Link}
            href={href}
            leftSection={<Icon aria-hidden="true" className="size-4" />}
          >
            {label}
          </Menu.Item>
        ))}
        <Menu.Divider />
        <ThemeToggle user={user} />
        <Menu.Sub
          opened={languageMenu !== null}
          onChange={(opened) =>
            setLanguageMenu((current) => (opened ? (current ?? "open") : null))
          }
          position="left-start"
        >
          <Menu.Sub.Target>
            <Menu.Sub.Item
              leftSection={<Globe aria-hidden="true" className="size-4" />}
              onClick={(event) =>
                setLanguageMenu(event.detail === 0 ? "focus-first" : "open")
              }
            >
              {localeLabels[locale as Locale] ?? localeLabels.en}
            </Menu.Sub.Item>
          </Menu.Sub.Target>
          <Menu.Sub.Dropdown className={dropdownClassName}>
            {locales.map((nextLocale) => (
              <Menu.Item
                key={nextLocale}
                closeMenuOnClick={false}
                ref={
                  languageMenu === "focus-first" && nextLocale === locales[0]
                    ? focusLanguageOption
                    : undefined
                }
                onClick={() => switchLocale(nextLocale)}
                leftSection={
                  <Check
                    aria-hidden="true"
                    className={
                      nextLocale === locale ? "size-4" : "size-4 opacity-0"
                    }
                  />
                }
              >
                {localeLabels[nextLocale]}
              </Menu.Item>
            ))}
          </Menu.Sub.Dropdown>
        </Menu.Sub>
        <Menu.Divider />
        <form action={withBasePath("/api/auth/logout")} method="post">
          <Menu.Item
            className="rounded-md text-destructive"
            closeMenuOnClick={false}
            leftSection={<LogOut aria-hidden="true" className="size-4" />}
            type="submit"
          >
            {common("signOut")}
          </Menu.Item>
        </form>
      </Menu.Dropdown>
    </Menu>
  );
}
