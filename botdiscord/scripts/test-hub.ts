import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { ChannelType, MessageFlags } from "discord.js";
import { db } from "../src/lib/db";
import { HUB_CHANNEL_ID, readHubTemplate } from "../src/lib/hub-template";
import { resolveHubActor, hubStreamerRoleId, hubTicketCategoryIds } from "../src/server/hub-access";
import { claimHubTicket, listHubTickets, personalTickets, rateHubTicket, readHubNotifications, searchHubPlayers } from "../src/server/hub-records";
import { handleHub } from "../src/server/bot/hub";
import { notifyHub } from "../src/server/bot/hub-notifications";
import { hubHome } from "../src/server/bot/hub-panel";
import { steamProfileLink } from "../src/lib/whitelist-discord";
import { createWhitelistApplication, decideWhitelistApplication, recordVoiceVerification } from "../src/server/whitelist";
import { FDO_CHANNEL_ID, FDO_CITIZEN_ROLE_ID, FDO_DEPARTMENTS } from "../src/lib/fdo";
import { fdoPanel, handleFdo } from "../src/server/bot/fdo";
import { COMMUNITY_PANELS } from "../src/lib/community-panels";
import { RECRUITMENT_BANDI, STAFF_INTERVIEW_CHANNEL_ID } from "../src/lib/recruitment";
import { groupsOf, parseBandoQuestions } from "../src/lib/bandi";
import { communityModal } from "../src/server/bot/community-panels";
import { syncRecruitmentOutcome } from "../src/server/bot/bandi";
import { reviewRecruitment } from "../src/server/recruitment-review";
import { planNickname } from "../src/server/bot/nicknames";
import { discordImage } from "../src/server/bot/discord-images";
import { buildTicketPanel } from "../src/server/bot/tickets";

const schema = new URL(process.env.DATABASE_URL ?? "postgres://localhost").searchParams.get("schema");
if (!/^hub_test_[a-z0-9_]+$/.test(schema ?? "")) throw new Error("Imposta DATABASE_URL su uno schema di test isolato hub_test_*.");
const guildId = "900000000000000001";
const playerId = "900000000000000002";
const staffId = "900000000000000003";
const otherId = "900000000000000004";
const roleId = "900000000000000005";
const streamerId = "900000000000000006";
const panelId = "900000000000000007";
process.env.DISCORD_GUILD_ID = guildId;

let normal: string;
let closed: string;
let foreign: string;
const CASES = ["hub.tickets.view", "hub.tickets.claim", "hub.tickets.close", "hub.players.search"];

test("pannello ticket V2: avatar, motivo, risposte storiche e controlli staff", async () => {
  const ticket = await db.ticket.findUniqueOrThrow({ where: { id: normal }, include: { category: true } });
  const avatar = "https://cdn.discordapp.com/embed/avatars/0.png";
  const payload = buildTicketPanel({
    ...ticket, number: 10, status: "CLOSED", reason: "Altro",
    formData: { answers: { description: "Prima riga\nSeconda riga @everyone", campo_storico: "Risposta recuperata" } },
  }, [ticket.category], avatar);
  const [summary, actions] = payload.components.map((container) => container.toJSON());
  assert.equal(payload.flags, MessageFlags.IsComponentsV2);
  assert.equal(summary.accent_color, undefined);
  assert.match(JSON.stringify(summary), /#0010.*avatars\/0\.png/);
  assert.match(JSON.stringify(summary), /Motivo.*Altro.*Risposta recuperata/);
  assert.doesNotMatch(JSON.stringify(summary), /@everyone/);
  assert.match(JSON.stringify(actions), /"custom_id":"ticket:claim"[^}]*"disabled":true/);
  assert.match(JSON.stringify(actions), /"custom_id":"ticket:reopen"[^}]*"disabled":false/);
});

before(async () => {
  const department = await db.ticketCategory.create({
    data: { key: "test-support", label: "Supporto", supportRoleIds: [], staffRoleIds: [], suggestedRoleNames: [] },
  });
  const different = await db.ticketCategory.create({
    data: { key: "test-private", label: "Altro reparto", supportRoleIds: [], staffRoleIds: [], suggestedRoleNames: [] },
  });
  await db.managementRole.create({
    data: { key: "hub-test-staff", name: "Staff test", discordRoleId: roleId, sitePermissions: CASES, discordPermissions: [], sections: [] },
  });
  await db.ticketPermission.create({
    data: { categoryId: department.id, discordRoleId: roleId, canClaim: true, canClose: false },
  });
  await db.member.createMany({ data: [
    { discordId: playerId, discordUsername: "test-player", icFirstName: "Ada", icLastName: "Test", lastRoleIds: [], discordRoleIds: [] },
    { discordId: otherId, discordUsername: "test-other", lastRoleIds: [], discordRoleIds: [] },
    { discordId: staffId, discordUsername: "test-staff", lastRoleIds: [], discordRoleIds: [] },
  ] });
  const records = await db.$transaction([
    db.ticket.create({ data: { number: 10, categoryId: department.id, ownerId: playerId, ownerTag: "test-player" } }),
    db.ticket.create({ data: { number: 11, categoryId: department.id, ownerId: playerId, ownerTag: "test-player", status: "CLOSED" } }),
    db.ticket.create({ data: { number: 12, categoryId: different.id, ownerId: otherId, ownerTag: "test-other" } }),
  ]);
  [normal, closed, foreign] = records.map((record) => record.id) as [string, string, string];
  await db.hubPanel.create({ data: { guildId, channelId: HUB_CHANNEL_ID, messageId: panelId, template: { streamerRoleId: streamerId } } });
});

after(() => db.$disconnect());

function fakeButton(customId: string, userId: string, roles: string[] = [], publicPanel = false) {
  const output: Record<string, unknown>[] = [];
  const interaction = {
    customId, guildId, channelId: HUB_CHANNEL_ID,
    guild: { members: { fetch: async ({ force }: { force: boolean }) => {
      assert.equal(force, true);
      return { roles: { cache: new Map(roles.map((role) => [role, true])) } };
    } } },
    user: { id: userId, displayName: "Utente Test", displayAvatarURL: () => "https://cdn.discordapp.com/embed/avatars/0.png" },
    message: { id: publicPanel ? panelId : "private", flags: { has: () => !publicPanel } },
    deferred: false, replied: false,
    isButton: () => true, isStringSelectMenu: () => false, isModalSubmit: () => false, isMessageComponent: () => true,
    async deferReply(payload: { flags: number }) { assert.equal(payload.flags, MessageFlags.Ephemeral); this.deferred = true; },
    async deferUpdate() { this.deferred = true; },
    async editReply(payload: Record<string, unknown>) { output.push(payload); this.replied = true; },
    async reply(payload: Record<string, unknown>) { output.push(payload); this.replied = true; },
  };
  return { interaction, output };
}

async function click(id: string, user: string, roles: string[] = [], publicPanel = false) {
  const request = fakeButton(id, user, roles, publicPanel);
  await handleHub(request.interaction as never);
  assert.equal(request.output.length, 1);
  assert.ok(Number(request.output[0].flags) & MessageFlags.IsComponentsV2);
  return JSON.stringify(request.output[0]);
}

test("pannello Components V2 entro i limiti Discord, con sette aree configurabili", () => {
  const root = hubHome(readHubTemplate(null), "rhub:open", true).toJSON();
  function count(value: unknown): number {
    if (!value || typeof value !== "object") return 0;
    if (Array.isArray(value)) return value.reduce((sum, item) => sum + count(item), 0);
    const obj = value as { type?: number; components?: unknown; accessory?: unknown };
    return Number(typeof obj.type === "number") + count(obj.components) + count(obj.accessory);
  }
  assert.equal(root.components.filter((component) => component.type === 9).length, 7);
  assert.ok(count(root) <= 40);
  assert.ok(JSON.stringify(root).includes("rhub:open:staff"));
});

test("player, staff, sessioni concorrenti, possesso pratica e perdita ruolo", async () => {
  const player = await click("rhub:open:player", playerId, [], true);
  const other = await click("rhub:open:player", otherId, [], true);
  assert.match(player, /BENVENUTO/);
  const first = player.match(/rhub:([^:"]+):tickets/)?.[1];
  const second = other.match(/rhub:([^:"]+):tickets/)?.[1];
  assert.ok(first && second && first !== second);
  assert.match(await click(`rhub:${first}:tickets`, otherId), /SESSIONE SCADUTA/);
  assert.match(await click(`rhub:${first}:ticket:${foreign}`, playerId), /PRATICA NON ACCESSIBILE/);
  assert.match(await click("rhub:open:staff", playerId, [], true), /AREA RISERVATA ALLO STAFF/);
  const staff = await click("rhub:open:staff", staffId, [roleId], true);
  const token = staff.match(/rhub:([^:"]+):stafftickets/)?.[1];
  assert.ok(token);
  assert.match(await click(`rhub:${token}:stafftickets`, staffId, [roleId]), /GESTIONE TICKET/);
  assert.match(await click(`rhub:${token}:stafftickets`, staffId), /AUTORIZZAZIONE INSUFFICIENTE/);
  assert.match(await click(`rhub:${token}:staffticket:${foreign}`, staffId, [roleId]), /PRATICA NON ACCESSIBILE/);
});

test("Creator Center verifica il ruolo configurato anche per lo staff", async () => {
  assert.equal(await hubStreamerRoleId(guildId), streamerId);
  assert.match(await click("rhub:open:creator", playerId, [streamerId], true), /Ticket Streamer/);
  assert.match(await click("rhub:open:creator", playerId, [], true), /ACCESSO RISERVATO/);
  assert.match(await click("rhub:open:creator", staffId, [roleId], true), /ACCESSO RISERVATO/);
});

test("lettura comune, presa in carico concorrente una volta sola, ricerca con scope e audit", async () => {
  const actor = await resolveHubActor(staffId, [roleId]);
  assert.equal((await hubTicketCategoryIds(actor, "close")).length, 0);
  const claims = await Promise.all([
    claimHubTicket(actor, normal, "Staff", "web"), claimHubTicket(actor, normal, "Staff", "discord"),
  ]);
  assert.equal(claims.filter((result) => result.status === "OK").length, 1);
  assert.equal(claims.filter((result) => result.status === "CONFLICT").length, 1);
  assert.equal((await listHubTickets({ ...personalTickets(playerId), id: normal }))[0]?.assignedToId, staffId);
  assert.equal((await listHubTickets({ ...personalTickets(otherId), id: normal })).length, 0);
  assert.equal((await searchHubPlayers(actor, "#12")).length, 0);
  assert.equal((await searchHubPlayers(actor, "Ada Test"))[0]?.discordId, playerId);
  assert.equal(await db.ticketEvent.count({ where: { ticketId: normal, type: "CLAIM" } }), 1);
});

test("feedback proprietario e unicità; DM V2 e mancata consegna senza falsa lettura", async () => {
  assert.equal(await rateHubTicket(otherId, closed, 4, ""), "DENIED");
  assert.equal(await rateHubTicket(playerId, closed, 4, "test"), "OK");
  assert.equal(await rateHubTicket(playerId, closed, 5, "test"), "DUPLICATE");
  let dmFlags = 0;
  let dmContent = "";
  const input = { eventKey: "test.dm.ok", discordId: playerId, title: "Test", body: "Test", ticketId: closed };
  await notifyHub({ users: { fetch: async () => ({ send: async ({ flags, components }: { flags: number; components: unknown[] }) => {
    dmFlags = flags;
    dmContent = JSON.stringify(components);
    return { id: "dm-test" };
  } }) } } as never, input, { feedback: true });
  assert.ok(dmFlags & MessageFlags.IsComponentsV2);
  assert.doesNotMatch(dmContent, /Riverside Hub|discord\.com\/channels/i);
  assert.match(dmContent, /rhub:feedback:/);
  await notifyHub({ users: { fetch: async () => { throw new Error("DM non disponibile"); } } } as never,
    { ...input, eventKey: "test.dm.fail" });
  const failed = await db.hubNotification.findUniqueOrThrow({ where: { eventKey: "test.dm.fail" } });
  assert.equal(failed.dmStatus, "FAILED");
  assert.equal(failed.readAt, null);
  await readHubNotifications(otherId, failed.id);
  assert.equal((await db.hubNotification.findUniqueOrThrow({ where: { id: failed.id } })).readAt, null);
  await readHubNotifications(playerId, failed.id);
  assert.ok((await db.hubNotification.findUniqueOrThrow({ where: { id: failed.id } })).readAt);
});

test("whitelist condivisa: Steam, verifica, duplicati, voce bianca, approvazione e rimando", async () => {
  const member = await db.member.findUniqueOrThrow({ where: { discordId: playerId } });
  const actor = { displayName: "Staff test", discordId: staffId };
  const self = { ...actor, discordId: playerId };
  const url = "https://steamcommunity.com/id/incity";
  assert.equal(steamProfileLink(`${url}/?utm_source=test`), url);
  assert.equal(steamProfileLink("https://steamcommunity.com.example.org/id/incity"), null);
  const input = {
    memberId: member.id, background: "Background nel database di test", age: 20,
    actor: self, selfService: true, answers: { steam: url },
  };
  await assert.rejects(createWhitelistApplication(input), /verifica Discord/);
  await db.member.update({ where: { id: member.id }, data: { verificationStatus: "VERIFIED" } });
  const results = await Promise.allSettled([createWhitelistApplication(input), createWhitelistApplication(input)]);
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  const app = await db.whitelistApplication.findFirstOrThrow({ where: { memberId: member.id } });
  assert.equal(app.status, "PENDING");
  assert.equal(await db.botCommand.count({ where: { type: "WHITELIST_SYNC_THREAD" } }), 1);
  const decision = { applicationId: app.id, actor, actorTag: "Staff test", fromDiscord: true };
  await assert.rejects(decideWhitelistApplication({ ...decision, decision: "APPROVED" }), /voce bianca/);
  await decideWhitelistApplication({ ...decision, decision: "POSTPONED", postponeReason: "Colloquio da ripetere", postponeHours: 24 });
  await assert.rejects(createWhitelistApplication(input), /ripresentare/);
  await recordVoiceVerification({ ...decision, status: "PASSED" });
  await assert.rejects(decideWhitelistApplication({ ...decision, decision: "APPROVED" }), /periodo di attesa/);
  await db.whitelistApplication.update({ where: { id: app.id }, data: { retryAt: new Date(Date.now() - 1000) } });
  await decideWhitelistApplication({ ...decision, decision: "APPROVED" });
  assert.equal((await db.member.findUniqueOrThrow({ where: { id: member.id } })).whitelistStatus, "APPROVED");
  assert.equal(await db.botCommand.count({ where: { type: "WHITELIST_APPROVE" } }), 1);
  await assert.rejects(decideWhitelistApplication({ ...decision, decision: "REJECTED", rejectionReason: "Test" }), /esito definitivo/);
});

test("comunicati FDO: reparto esatto, nessun bypass amministratore, ruolo ricontrollato all'invio", async () => {
  const channel = { type: ChannelType.GuildText, id: FDO_CHANNEL_ID };
  const [governo, lspd, ems] = FDO_DEPARTMENTS;
  const panel = fdoPanel().toJSON();
  const row = panel.components.at(-1);
  assert.equal(row?.type, 1);
  assert.deepEqual(row?.type === 1 ? row.components.map((component) => "custom_id" in component && component.custom_id) : [],
    ["fdo:open:governo", "fdo:open:lspd", "fdo:open:ems"]);
  assert.equal(panel.accent_color, undefined);
  assert.ok(!JSON.stringify(panel).includes("<@&"));
  function fake(action: "open" | "send" | "slash", roleIds: string[], key = ems.key as string) {
    const outputs: { kind: string; data: unknown }[] = [];
    const interaction = {
      customId: `fdo:${action}:${key}`, channelId: channel.id, guildId,
      guild: { members: { fetch: async ({ force }: { force: boolean }) => {
        assert.equal(force, true);
        return { id: staffId, user: { tag: "Test staff" }, permissions: { has: () => true },
          roles: { cache: new Map(roleIds.map((id) => [id, true])) } };
      } } },
      client: {}, id: "900000000000000008", user: { id: staffId, bot: false },
      channel: { ...channel, send: async (data: unknown) => {
        outputs.push({ kind: "send", data });
        return { id: "900000000000000009", url: "https://discord.com/channels/1/2/3" };
      } },
      deferred: false, isButton: () => action === "open", isModalSubmit: () => action === "send",
      isChatInputCommand: () => action === "slash",
      options: { getString: () => key },
      async deferReply() { this.deferred = true; },
      async reply(data: unknown) { outputs.push({ kind: "reply", data }); },
      async editReply(data: unknown) { outputs.push({ kind: "reply", data }); },
      async showModal(data: unknown) { outputs.push({ kind: "modal", data }); },
      fields: { getTextInputValue: (id: string) => id === "title" ? ""
        : `**Testo libero**\n- Paragrafo @everyone <@&900000000000000010>\n- <@&${FDO_CITIZEN_ROLE_ID}>` },
    };
    return { interaction, outputs };
  }
  for (const [action, roles] of [["open", []], ["open", [lspd.roleId]], ["slash", []], ["send", [governo.roleId]]] as const) {
    const attempt = fake(action, [...roles]);
    await handleFdo(attempt.interaction as never);
    assert.deepEqual(attempt.outputs.map((item) => item.kind), ["reply"]);
    assert.match(JSON.stringify(attempt.outputs[0]), /ACCESSO RISERVATO/);
  }
  const open = fake("open", [ems.roleId]);
  await handleFdo(open.interaction as never);
  assert.equal(open.outputs[0].kind, "modal");
  const slash = fake("slash", [ems.roleId]);
  await handleFdo(slash.interaction as never);
  assert.equal(slash.outputs[0].kind, "modal");
  const publish = fake("send", [ems.roleId]);
  await handleFdo(publish.interaction as never);
  assert.deepEqual(publish.outputs.map((item) => item.kind), ["send", "reply"]);
  const notice = publish.outputs[0].data as { allowedMentions: unknown; flags: number };
  assert.equal(notice.flags, MessageFlags.IsComponentsV2);
  assert.deepEqual(notice.allowedMentions, { roles: [FDO_CITIZEN_ROLE_ID], parse: [] });
  const json = JSON.stringify(notice);
  assert.ok(!json.includes("@everyone"));
  assert.ok(!json.includes("<@&900000000000000010>"));
  assert.equal(json.split(`<@&${FDO_CITIZEN_ROLE_ID}>`).length - 1, 1);
  assert.ok(json.includes("Comunicato EMS"));
  assert.ok(json.includes("**Testo libero**"));
});

test("community: moduli entro cinque campi, foto richiesta e consenso solo per il contest", () => {
  for (const entry of COMMUNITY_PANELS) {
    const modal = communityModal(entry).toJSON();
    assert.ok(modal.components.length <= 5, entry.key);
    const json = JSON.stringify(modal);
    assert.equal(json.includes('"custom_id":"socials"'), entry.key === "contest");
    assert.equal(json.includes('"custom_id":"photo"'), entry.key !== "roles");
  }
});

test("bandi Staff e Streamer a due passaggi; approvazione Staff apre soltanto il vocale", async () => {
  const [staff, streamer] = RECRUITMENT_BANDI;
  assert.deepEqual(groupsOf(parseBandoQuestions(staff.questions)).map((group) => group.length), [5, 3]);
  assert.deepEqual(groupsOf(parseBandoQuestions(streamer.questions)).map((group) => group.length), [5, 4]);
  await db.bandoConfig.create({ data: {
    key: "staff", label: staff.label, title: staff.title, description: staff.description,
    roleIds: [roleId], grantRoleIds: [staff.reviewRoleId], questions: staff.questions,
  } });
  const app = await db.application.create({ data: { type: "staff", applicantName: "Candidato test", discordId: playerId } });
  await assert.rejects(reviewRecruitment(app.id, "APPROVED", { discordId: staffId, tag: "Revisore", roleIds: [] }), /ruolo responsabile/);
  await reviewRecruitment(app.id, "APPROVED", { discordId: staffId, tag: "Revisore", roleIds: [roleId] });
  const reviewed = await db.application.findUniqueOrThrow({ where: { id: app.id } });
  const candidate = { id: playerId, roles: { add: async () => assert.fail("Non assegnare ruoli Staff al candidato") } };
  let allowed = false;
  const voice = { type: ChannelType.GuildVoice, permissionOverwrites: {
    cache: { has: () => allowed },
    edit: async (target: typeof candidate | string, permissions: Record<string, boolean | null>) => {
      assert.equal(typeof target === "string" ? target : target.id, playerId);
      allowed = permissions.ViewChannel === true && permissions.Connect === true;
    },
  }, permissionsFor: () => ({ has: () => allowed }) };
  const mock = {
    guilds: { fetch: async () => ({
      channels: { fetch: async (id: string) => { assert.equal(id, STAFF_INTERVIEW_CHANNEL_ID); return voice; } },
      members: { fetch: async () => candidate },
    }) },
    users: { fetch: async () => ({ send: async () => ({ id: "dm-test" }) }) },
  };
  await syncRecruitmentOutcome(mock as never, app.id, "APPROVED", reviewed.reviewedAt!.toISOString());
  assert.equal(allowed, true);
  await reviewRecruitment(app.id, "REJECTED", { discordId: staffId, tag: "Revisore", roleIds: [roleId] });
  const reverted = await db.application.findUniqueOrThrow({ where: { id: app.id } });
  await syncRecruitmentOutcome(mock as never, app.id, "REJECTED", reverted.reviewedAt!.toISOString());
  assert.equal(allowed, false);
});

test("nickname staff: prefisso del grado più alto e ripristino del nome originale", async () => {
  await db.nicknameRule.createMany({ data: [
    { label: "Helper", roleId: "helper", prefix: "[ʜᴇʟᴘᴇʀ]", priority: 10, exceptionsRoleIds: [] },
    { label: "Admin", roleId: "admin", prefix: "[ᴀᴅᴍɪɴ]", priority: 20, exceptionsRoleIds: [] },
  ] });
  const rules = await db.nicknameRule.findMany({ orderBy: { priority: "desc" } });
  const base = { current: "[IC] Riverside", displayName: "Riverside", username: "test", state: null };
  const helper = planNickname({ ...base, roles: new Set(["helper"]) }, rules);
  assert.equal(helper.desired, "[ʜᴇʟᴘᴇʀ] [IC] Riverside");
  const helperState = { discordId: staffId, originalNickname: helper.original, appliedNickname: helper.desired!, restoreOnRemoval: true };
  const admin = planNickname({ ...base, current: helper.desired, state: helperState, roles: new Set(["helper", "admin"]) }, rules);
  assert.equal(admin.desired, "[ᴀᴅᴍɪɴ] [IC] Riverside");
  const adminState = { ...helperState, appliedNickname: admin.desired! };
  assert.equal(planNickname({ ...base, current: admin.desired, state: adminState, roles: new Set(["helper"]) }, rules).desired, helper.desired);
  assert.equal(planNickname({ ...base, current: admin.desired, state: adminState, roles: new Set() }, rules).desired, "[IC] Riverside");
  assert.equal(planNickname({ ...base, current: admin.desired, state: { ...adminState, originalNickname: null }, roles: new Set() }, rules).desired, null);
});

test("upload immagini da un modulo Discord: URL effimero e MIME assente non causano un falso errore di dimensione", async (t) => {
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZsAAAAASUVORK5CYII=", "base64");
  const url = "https://cdn.discordapp.com/ephemeral-attachments/123/456/photo.png";
  const fetchMock = t.mock.method(globalThis, "fetch", async () => new Response(png));
  const image = await discordImage({ url, size: png.length }, "media");
  assert.equal(image.name, "media.png");
  assert.deepEqual(image.attachment, png);
  await assert.rejects(discordImage({ url, size: 6 * 1024 * 1024 + 1 }, "media"), /supera 6 MB/);
  await assert.rejects(discordImage({ url: "https://example.com/attachments/123/456/photo.png", size: png.length }, "media"), /allegato Discord non è valido/);
  assert.equal(fetchMock.mock.callCount(), 1);
});
