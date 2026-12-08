import { Navbar } from "@/components/site/navbar";
import { Footer } from "@/components/site/footer";
import { getSessionUser } from "@/lib/auth";
import { discordAvatarUrl } from "@/lib/utils";

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();

  return (
    <div className="flex min-h-screen flex-col">
      <Navbar
        user={
          user
            ? {
                username: user.username,
                displayName: user.globalName || user.username,
                avatarUrl: discordAvatarUrl(user),
                isAdmin: user.isAdmin,
              }
            : null
        }
      />
      <main className="flex-1">{children}</main>
      <Footer />
    </div>
  );
}
