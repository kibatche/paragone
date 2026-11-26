/**
 * @author [A likely boring stuff made by] Shevek
 * @desc vocabulary.ts : Les valeurs que prennent les champs des données (classes, scores, motifs, verdicts,
 *       statuts, masques) et les phrases qui les expliquent.
 */

import { TAINT_VERDICTS } from "../analyze/constants/taint_constants";
import {
  IMPACT_CLASSES,
  INVENTORY_CLASSES,
  LEAD_KINDS,
  type ImpactClass,
  type InventoryClass,
  type LeadKind,
} from "../analyze/constants/lead";
import {
  FILE_STATUSES,
  HUMAN_SCORES,
  QUEUE_MASKS,
  type FileStatus,
  type QueueMask,
} from "../db/constants";
import {
  JUDGE_SCORES,
  REJECT_REASONS,
  type JudgeScore,
  type RejectReason,
} from "./constants";
import { WORDING } from "./wording";

/** Définition d'une classe d'impact et sens de chaque score et motif de rejet pour elle. */
interface ClassRubric {
  definition: string;
  scores: Record<JudgeScore, string>;
  reasons: Record<RejectReason, string>;
}

/** Phrase de chaque verdict de taint et de chaque motif d'arrêt d'une chaîne. */
interface TaintLegends {
  verdict: Record<string, string>;
  endKind: Record<string, string>;
}

/** Toutes les valeurs énumérées des données, et leurs explications. */
export interface Vocabulary {
  impactClasses: ImpactClass[];
  inventoryClasses: InventoryClass[];
  leadKinds: LeadKind[];
  fileStatuses: FileStatus[];
  judgeScores: JudgeScore[];
  rejectReasons: RejectReason[];
  humanScores: string[];
  queueMasks: QueueMask[];
  taintVerdicts: string[];
  taintEndKinds: string[];
  legends: TaintLegends;
  rubrics: Record<ImpactClass, ClassRubric>;
}

function legends(): TaintLegends {
  const { verdictLegend, endKindLegend } = WORDING.case;
  return { verdict: { ...verdictLegend }, endKind: { ...endKindLegend } };
}

function rubrics(): Record<ImpactClass, ClassRubric> {
  const entries = IMPACT_CLASSES.map((cls) => {
    const { definition, scores, reasons } = WORDING[cls].rubric;
    return [cls, { definition, scores, reasons }] as const;
  });
  return Object.fromEntries(entries) as Record<ImpactClass, ClassRubric>;
}

export function getVocabulary(): Vocabulary {
  const taintLegends = legends();
  return {
    impactClasses: [...IMPACT_CLASSES],
    inventoryClasses: [...INVENTORY_CLASSES],
    leadKinds: [...LEAD_KINDS],
    fileStatuses: [...FILE_STATUSES],
    judgeScores: [...JUDGE_SCORES],
    rejectReasons: [...REJECT_REASONS],
    humanScores: [...HUMAN_SCORES],
    queueMasks: [...QUEUE_MASKS],
    taintVerdicts: [...TAINT_VERDICTS],
    taintEndKinds: Object.keys(taintLegends.endKind),
    legends: taintLegends,
    rubrics: rubrics(),
  };
}
