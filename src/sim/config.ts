import worldJson from '../config/world.json';
import trainsJson from '../config/trains.json';
import materialsJson from '../config/materials.json';
import researchJson from '../config/research.json';
import rivalsJson from '../config/rivals.json';
import campaignJson from '../config/campaign.json';
import achievementsJson from '../config/achievements.json';
import eventsJson from '../config/events.json';
import difficultyJson from '../config/difficulty.json';
import balanceJson from '../config/balance.json';
import type {
  BalanceConfig,
  CampaignChapterConfig,
  CityConfig,
  DifficultyConfig,
  DifficultyId,
  EventTemplateConfig,
  GameConfigBundle,
  MaterialConfig,
  MaterialId,
  ResearchNodeConfig,
  RivalConfig,
  TrainConfig,
  WorldConfig,
  AchievementConfig,
} from './types.ts';

export const GAME_CONFIG: GameConfigBundle = {
  world: worldJson as WorldConfig,
  trains: trainsJson as TrainConfig[],
  materials: materialsJson as MaterialConfig[],
  research: researchJson as ResearchNodeConfig[],
  rivals: rivalsJson as RivalConfig[],
  campaign: campaignJson as CampaignChapterConfig[],
  achievements: achievementsJson as AchievementConfig[],
  events: eventsJson as EventTemplateConfig[],
  difficulties: difficultyJson as DifficultyConfig[],
  balance: balanceJson as BalanceConfig,
};

export function getCityById(config: GameConfigBundle, cityId: string): CityConfig | undefined {
  return config.world.cities.find((c) => c.id === cityId);
}

export function getTrainConfig(config: GameConfigBundle, modelId: string): TrainConfig | undefined {
  return config.trains.find((t) => t.id === modelId);
}

export function getMaterialConfig(config: GameConfigBundle, id: MaterialId): MaterialConfig | undefined {
  return config.materials.find((m) => m.id === id);
}

export function getResearchConfig(config: GameConfigBundle, id: string): ResearchNodeConfig | undefined {
  return config.research.find((r) => r.id === id);
}

export function getDifficultyConfig(config: GameConfigBundle, id: DifficultyId): DifficultyConfig {
  return config.difficulties.find((d) => d.id === id) ?? config.difficulties[1] ?? config.difficulties[0];
}

export function getRivalConfig(
  config: GameConfigBundle,
  id: string
): RivalConfig | undefined {
  return config.rivals.find((r) => r.id === id);
}

export function getEraConfig(config: GameConfigBundle, era: number) {
  return config.balance.eras.find((e) => e.era === era) ?? config.balance.eras[0];
}
