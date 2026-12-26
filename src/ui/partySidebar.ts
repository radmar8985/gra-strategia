import { formatHeroShortAura, getPlayerUnitStackDmg } from '../core/metaProgression';
import { BuildingLevels, RunHeroState, RunUnitStack } from '../core/types';
import { HERO_DEFINITIONS, UNIT_DEFINITIONS } from '../data';
import { renderHeroPortraitMarkup, renderUnitStackPortraitMarkup } from './portrait';

export function renderExpeditionPartyCardsMarkup(
  hero: RunHeroState,
  army: readonly RunUnitStack[],
  buildingLevels: BuildingLevels
): string {
  const heroDef = HERO_DEFINITIONS[hero.heroId];
  const shortAura = formatHeroShortAura(hero.heroId, buildingLevels.tavern);
  const heroHpPercent =
    hero.maxHp > 0
      ? Math.max(0, Math.min(100, Math.round((hero.currentHp / hero.maxHp) * 100)))
      : 0;

  const heroCardMarkup = `
    <article class="party-unit-card party-unit-card-hero">
      ${renderHeroPortraitMarkup({
        heroId: hero.heroId,
        size: 'md',
        showCodeBadge: true,
      })}
      <div class="party-unit-body">
        <div class="party-unit-name">${heroDef.name} (Bohater)</div>
        <div class="party-hp-bar">
          <div class="party-hp-bar-fill" style="width: ${heroHpPercent}%"></div>
          <span class="party-hp-bar-text">${hero.currentHp}/${hero.maxHp} HP</span>
        </div>
        <div class="party-stat-line">
          <span class="party-stat-glyph">⚔</span>
          <span>DMG ${heroDef.baseDmg}</span>
        </div>
        <div class="party-stat-line party-stat-line-muted">
          <span class="party-stat-glyph">»</span>
          <span>Ruch ${heroDef.speed} • Zasięg ${heroDef.range}</span>
        </div>
        <div class="party-aura-tag">
          <span class="party-aura-star">✴</span>
          <span>${shortAura}</span>
        </div>
      </div>
    </article>
  `;

  const armyCardsMarkup =
    army.length === 0
      ? '<div class="party-empty-note">Brak żywych oddziałów</div>'
      : army
          .map((stack) => createExpeditionUnitCardMarkup(stack, buildingLevels.forge))
          .join('');

  return `${heroCardMarkup}${armyCardsMarkup}`;
}

function createExpeditionUnitCardMarkup(
  stack: RunUnitStack,
  forgeLevel: number
): string {
  const unitDef = UNIT_DEFINITIONS[stack.unitType];
  const stackDmg = getPlayerUnitStackDmg(stack.unitType, stack.count, forgeLevel);
  const hpPercent =
    stack.maxHp > 0
      ? Math.max(0, Math.min(100, Math.round((stack.currentHp / stack.maxHp) * 100)))
      : 0;

  return `
    <article class="party-unit-card">
      ${renderUnitStackPortraitMarkup({
        unitType: stack.unitType,
        count: stack.count,
        size: 'md',
        badgeMode: 'codeCount',
      })}
      <div class="party-unit-body">
        <div class="party-unit-name">${unitDef.name} x${stack.count}</div>
        <div class="party-hp-bar">
          <div class="party-hp-bar-fill" style="width: ${hpPercent}%"></div>
          <span class="party-hp-bar-text">${stack.currentHp}/${stack.maxHp} HP</span>
        </div>
        <div class="party-stat-line">
          <span class="party-stat-glyph">⚔</span>
          <span>DMG ${stackDmg}</span>
        </div>
        <div class="party-stat-line party-stat-line-muted">
          <span class="party-stat-glyph">»</span>
          <span>Ruch ${unitDef.speed} • Zasięg ${unitDef.range}</span>
        </div>
      </div>
    </article>
  `;
}

export function renderExpeditionPartySidebarShell(listId: string): string {
  return `
    <aside class="expedition-party-sidebar">
      <span class="ornate-corner ornate-corner-tl" aria-hidden="true"></span>
      <span class="ornate-corner ornate-corner-tr" aria-hidden="true"></span>
      <span class="ornate-corner ornate-corner-bl" aria-hidden="true"></span>
      <span class="ornate-corner ornate-corner-br" aria-hidden="true"></span>

      <div class="expedition-sidebar-header">
        <h2 class="expedition-sidebar-title">BOHATER I ARMIA WYPRAWY</h2>
        <div class="expedition-sidebar-divider" aria-hidden="true"></div>
      </div>

      <div id="${listId}" class="expedition-party-list"></div>
    </aside>
  `;
}
