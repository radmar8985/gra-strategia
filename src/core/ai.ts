import {
  applyEnemyTurnAction,
  applyPlayerTurnAction,
  BATTLE_GRID_SIZE,
  getAttackableTargetsFromPosition,
  getEffectiveAttackDamage,
  getEnemyHeroPiece,
  getManhattanDistance,
  getPieceById,
  getPlayerHeroPiece,
  getReachableMovePositionsForBoard,
  isPieceBlockedByAntiSpam,
  isPositionInHeroAura,
  isRangedPieceEngagedInMelee,
  isSamePosition,
  recalculatePiecesWithAuras,
} from './battle';
import {
  AiCandidateAction,
  BattleSide,
  BattleState,
  BoardPiece,
  GridPosition,
} from './types';

export const AI_SCORE_WEIGHTS = {
  killPlayerHero: 1000,
  damagePlayerHero: 60,
  defendAiHeroRadiusBonus: 80,
  defendAiHeroMaxDistance: 2,
  killPlayerUnit: 55,
  damagePlayerUnit: 25,
  stepCloserToEnemy: 12,
  meleeAdvancePerStep: 22,
  meleeForwardRowBonus: 12,
  dwarfFrontlineBonus: 24,
  dwarfEngageElfBonus: 48,
  assassinTargetElfBonus: 40,
  assassinTargetHeroBonus: 30,
  elfMeleePenaltyAvoidance: -90,
  heroAheadOfFrontlinePenalty: -150,
  heroAheadPerRowPenalty: -50,
  heroThreatDamageWeight: -3.2,
  heroLethalThreatPenalty: -260,
  dwarfThreatDamageWeight: -0.45,
  assassinThreatDamageWeight: -0.9,
  elfThreatDamageWeight: -1.35,
  ownHeroThreatWeightForUnits: -1.2,
} as const;

function getOppositeSide(side: BattleSide): BattleSide {
  return side === 'enemy' ? 'player' : 'enemy';
}

function getHeroPieceForSide(
  pieces: readonly BoardPiece[],
  side: BattleSide
): BoardPiece | null {
  return side === 'enemy' ? getEnemyHeroPiece(pieces) : getPlayerHeroPiece(pieces);
}

function getForwardProgress(side: BattleSide, rowY: number): number {
  return side === 'enemy' ? rowY : BATTLE_GRID_SIZE - 1 - rowY;
}

function getDistanceToNearestPiece(
  position: GridPosition,
  targets: readonly BoardPiece[]
): number {
  if (targets.length === 0) {
    return 0;
  }

  let nearestDistance = Number.POSITIVE_INFINITY;
  for (const target of targets) {
    const distance = getManhattanDistance(position, target.position);
    if (distance < nearestDistance) {
      nearestDistance = distance;
    }
  }

  return nearestDistance;
}

function createEmptyThreatGrid(): number[][] {
  return Array.from({ length: BATTLE_GRID_SIZE }, () =>
    Array.from({ length: BATTLE_GRID_SIZE }, () => 0)
  );
}

function computeThreatGridForPiece(
  boardPieces: readonly BoardPiece[],
  attacker: BoardPiece
): number[][] {
  const grid = createEmptyThreatGrid();
  const reachableTiles = getReachableMovePositionsForBoard(boardPieces, attacker);
  const attackOrigins: GridPosition[] = [attacker.position, ...reachableTiles];

  for (const origin of attackOrigins) {
    const potentialDamage = getEffectiveAttackDamage(
      boardPieces,
      attacker,
      origin
    ).damage;

    for (let dy = -attacker.range; dy <= attacker.range; dy += 1) {
      const remainingRange = attacker.range - Math.abs(dy);
      const targetY = origin.y + dy;
      if (targetY < 0 || targetY >= BATTLE_GRID_SIZE) {
        continue;
      }
      const row = grid[targetY];
      if (row === undefined) {
        continue;
      }

      for (let dx = -remainingRange; dx <= remainingRange; dx += 1) {
        const targetX = origin.x + dx;
        if (targetX < 0 || targetX >= BATTLE_GRID_SIZE) {
          continue;
        }
        const currentValue = row[targetX] ?? 0;
        if (potentialDamage > currentValue) {
          row[targetX] = potentialDamage;
        }
      }
    }
  }

  return grid;
}

export function computeOpponentDamageThreatMap(
  boardPieces: readonly BoardPiece[],
  opponentSide: BattleSide
): number[][] {
  const totalGrid = createEmptyThreatGrid();
  const opponents = boardPieces.filter(
    (piece) => piece.side === opponentSide && piece.currentHp > 0
  );

  for (const opponent of opponents) {
    const pieceGrid = computeThreatGridForPiece(boardPieces, opponent);
    for (let y = 0; y < BATTLE_GRID_SIZE; y += 1) {
      const totalRow = totalGrid[y];
      const pieceRow = pieceGrid[y];
      if (totalRow === undefined || pieceRow === undefined) {
        continue;
      }
      for (let x = 0; x < BATTLE_GRID_SIZE; x += 1) {
        totalRow[x] = (totalRow[x] ?? 0) + (pieceRow[x] ?? 0);
      }
    }
  }

  return totalGrid;
}

function buildThreatGridsByOpponentId(
  boardPieces: readonly BoardPiece[],
  opponentSide: BattleSide
): ReadonlyMap<string, number[][]> {
  const map = new Map<string, number[][]>();
  for (const piece of boardPieces) {
    if (piece.side === opponentSide && piece.currentHp > 0) {
      map.set(piece.id, computeThreatGridForPiece(boardPieces, piece));
    }
  }
  return map;
}

function getThreatDamageAtPosition(
  threatGridsByOpponentId: ReadonlyMap<string, number[][]>,
  position: GridPosition,
  eliminatedOpponentId: string | null
): number {
  let totalDamage = 0;
  for (const [opponentId, grid] of threatGridsByOpponentId.entries()) {
    if (opponentId === eliminatedOpponentId) {
      continue;
    }
    totalDamage += grid[position.y]?.[position.x] ?? 0;
  }
  return totalDamage;
}

function evaluateSideAiCandidate(
  preMovePieces: readonly BoardPiece[],
  threatGridsByOpponentId: ReadonlyMap<string, number[][]>,
  actingSide: BattleSide,
  actingPiece: BoardPiece,
  destination: GridPosition,
  attackTargetId: string | null
): number {
  const opponentSide = getOppositeSide(actingSide);
  const movedPiecesRaw = isSamePosition(actingPiece.position, destination)
    ? [...preMovePieces]
    : preMovePieces.map((piece) =>
        piece.id === actingPiece.id ? { ...piece, position: destination } : piece
      );
  const piecesAfterMove = recalculatePiecesWithAuras(movedPiecesRaw);
  const movedActor = getPieceById(piecesAfterMove, actingPiece.id);

  if (movedActor === null) {
    return Number.NEGATIVE_INFINITY;
  }

  const ownHeroAfterMove = getHeroPieceForSide(piecesAfterMove, actingSide);
  let attackScore = 0;
  let battleEndsImmediately = false;
  let eliminatedOpponentId: string | null = null;
  let postActionPieces: BoardPiece[] = piecesAfterMove;

  if (attackTargetId !== null) {
    const targetPiece = getPieceById(piecesAfterMove, attackTargetId);
    if (targetPiece === null || targetPiece.side !== opponentSide) {
      return Number.NEGATIVE_INFINITY;
    }

    const { damage: dealtDamage, meleePenaltyApplied } = getEffectiveAttackDamage(
      piecesAfterMove,
      movedActor,
      destination
    );
    const willKillTarget = targetPiece.currentHp - dealtDamage <= 0;

    if (targetPiece.kind === 'hero') {
      if (willKillTarget) {
        attackScore += AI_SCORE_WEIGHTS.killPlayerHero;
        battleEndsImmediately = true;
      } else {
        attackScore +=
          AI_SCORE_WEIGHTS.damagePlayerHero + Math.min(45, dealtDamage * 0.9);
        if (movedActor.unitType === 'assassin') {
          attackScore += AI_SCORE_WEIGHTS.assassinTargetHeroBonus;
        }
      }
    } else {
      if (
        ownHeroAfterMove !== null &&
        getManhattanDistance(targetPiece.position, ownHeroAfterMove.position) <=
          AI_SCORE_WEIGHTS.defendAiHeroMaxDistance
      ) {
        attackScore += AI_SCORE_WEIGHTS.defendAiHeroRadiusBonus;
      }

      attackScore +=
        (willKillTarget
          ? AI_SCORE_WEIGHTS.killPlayerUnit
          : AI_SCORE_WEIGHTS.damagePlayerUnit) + Math.min(40, dealtDamage * 0.65);

      if (movedActor.unitType === 'assassin' && targetPiece.unitType === 'elf') {
        attackScore += AI_SCORE_WEIGHTS.assassinTargetElfBonus;
      }
    }

    if (meleePenaltyApplied && !willKillTarget) {
      attackScore -= 20;
    }

    if (willKillTarget) {
      eliminatedOpponentId = targetPiece.id;
      postActionPieces = recalculatePiecesWithAuras(
        piecesAfterMove.filter((piece) => piece.id !== targetPiece.id)
      );
    }
  }

  if (battleEndsImmediately) {
    return attackScore;
  }

  const preMoveOpponentPieces = preMovePieces.filter(
    (piece) => piece.side === opponentSide && piece.currentHp > 0
  );
  const survivingOpponentPieces = postActionPieces.filter(
    (piece) => piece.side === opponentSide && piece.currentHp > 0
  );
  const survivingOpponentElves = survivingOpponentPieces.filter(
    (piece) => piece.kind === 'unit' && piece.unitType === 'elf'
  );
  const survivingOpponentHero = getHeroPieceForSide(postActionPieces, opponentSide);

  const ownLivingAllies = postActionPieces.filter(
    (piece) => piece.side === actingSide && piece.id !== movedActor.id && piece.currentHp > 0
  );
  const ownMeleeAllies = ownLivingAllies.filter(
    (piece) => piece.kind === 'unit' && piece.range === 1
  );
  const ownDwarves = ownLivingAllies.filter(
    (piece) => piece.kind === 'unit' && piece.unitType === 'dwarf'
  );

  const distanceBefore = getDistanceToNearestPiece(
    actingPiece.position,
    preMoveOpponentPieces
  );
  const distanceAfter = getDistanceToNearestPiece(destination, preMoveOpponentPieces);
  const stepsCloser = Math.max(0, distanceBefore - distanceAfter);

  const forwardBefore = getForwardProgress(actingSide, actingPiece.position.y);
  const forwardAfter = getForwardProgress(actingSide, destination.y);
  const forwardGain = Math.max(0, forwardAfter - forwardBefore);

  const threatDamageAtDest = getThreatDamageAtPosition(
    threatGridsByOpponentId,
    destination,
    eliminatedOpponentId
  );

  let positioningScore = 0;

  if (movedActor.kind === 'hero') {
    positioningScore += threatDamageAtDest * AI_SCORE_WEIGHTS.heroThreatDamageWeight;
    if (threatDamageAtDest >= movedActor.currentHp) {
      positioningScore += AI_SCORE_WEIGHTS.heroLethalThreatPenalty;
    }

    if (ownMeleeAllies.length > 0) {
      const frontlineUnits = ownDwarves.length > 0 ? ownDwarves : ownMeleeAllies;
      let frontlineForward = -1;
      for (const ally of frontlineUnits) {
        const allyForward = getForwardProgress(actingSide, ally.position.y);
        if (allyForward > frontlineForward) {
          frontlineForward = allyForward;
        }
      }

      if (forwardAfter > frontlineForward) {
        const excessRows = forwardAfter - frontlineForward;
        positioningScore +=
          AI_SCORE_WEIGHTS.heroAheadOfFrontlinePenalty +
          excessRows * AI_SCORE_WEIGHTS.heroAheadPerRowPenalty;
      }

      if (forwardAfter > 2) {
        positioningScore -= (forwardAfter - 2) * 18;
      }

      const alliesInAura = ownLivingAllies.filter((ally) =>
        isPositionInHeroAura(ally.position, destination)
      ).length;
      const hasHeroAura =
        movedActor.enemyAuraDmgBonus > 0 || movedActor.heroId !== null;
      positioningScore += alliesInAura * (hasHeroAura ? 26 : 14);

      const distToClosestAlly = getDistanceToNearestPiece(destination, ownLivingAllies);
      if (distToClosestAlly >= 1 && distToClosestAlly <= 3) {
        positioningScore += 12;
      }
    } else {
      positioningScore += stepsCloser * AI_SCORE_WEIGHTS.stepCloserToEnemy;
    }

    return attackScore + positioningScore;
  }

  const postActionOwnHero = getHeroPieceForSide(postActionPieces, actingSide);
  const ownHeroThreatDamage =
    postActionOwnHero !== null
      ? getThreatDamageAtPosition(
          threatGridsByOpponentId,
          postActionOwnHero.position,
          eliminatedOpponentId
        )
      : 0;
  positioningScore +=
    ownHeroThreatDamage * AI_SCORE_WEIGHTS.ownHeroThreatWeightForUnits;

  if (movedActor.unitType === 'dwarf') {
    positioningScore += stepsCloser * AI_SCORE_WEIGHTS.meleeAdvancePerStep;
    positioningScore += forwardGain * AI_SCORE_WEIGHTS.meleeForwardRowBonus;

    if (postActionOwnHero !== null) {
      const heroForward = getForwardProgress(actingSide, postActionOwnHero.position.y);
      if (forwardAfter > heroForward) {
        positioningScore += AI_SCORE_WEIGHTS.dwarfFrontlineBonus;
      }
      if (
        forwardAfter >= heroForward &&
        getManhattanDistance(destination, postActionOwnHero.position) <= 3
      ) {
        positioningScore += 10;
      }
      if (
        survivingOpponentHero !== null &&
        getManhattanDistance(destination, survivingOpponentHero.position) <
          getManhattanDistance(postActionOwnHero.position, survivingOpponentHero.position)
      ) {
        positioningScore += 12;
      }
    }

    if (survivingOpponentElves.length > 0) {
      const elfDistBefore = getDistanceToNearestPiece(
        actingPiece.position,
        survivingOpponentElves
      );
      const elfDistAfter = getDistanceToNearestPiece(destination, survivingOpponentElves);
      if (elfDistAfter === 1) {
        positioningScore += AI_SCORE_WEIGHTS.dwarfEngageElfBonus;
      } else if (elfDistAfter < elfDistBefore) {
        positioningScore += (elfDistBefore - elfDistAfter) * 8;
      }
    }

    positioningScore += threatDamageAtDest * AI_SCORE_WEIGHTS.dwarfThreatDamageWeight;
    if (threatDamageAtDest >= movedActor.currentHp && eliminatedOpponentId === null) {
      positioningScore -= 35;
    }

    return attackScore + positioningScore;
  }

  if (movedActor.unitType === 'assassin') {
    positioningScore += stepsCloser * 18;
    positioningScore += forwardGain * 8;

    if (survivingOpponentElves.length > 0) {
      const elfDistBefore = getDistanceToNearestPiece(
        actingPiece.position,
        survivingOpponentElves
      );
      const elfDistAfter = getDistanceToNearestPiece(destination, survivingOpponentElves);
      if (elfDistAfter === 1) {
        positioningScore += 36;
      } else if (elfDistAfter < elfDistBefore) {
        positioningScore += (elfDistBefore - elfDistAfter) * 16;
      }
    }

    if (survivingOpponentHero !== null) {
      const heroDistBefore = getManhattanDistance(
        actingPiece.position,
        survivingOpponentHero.position
      );
      const heroDistAfter = getManhattanDistance(
        destination,
        survivingOpponentHero.position
      );
      if (heroDistAfter < heroDistBefore) {
        positioningScore += (heroDistBefore - heroDistAfter) * 12;
      }
    }

    positioningScore += threatDamageAtDest * AI_SCORE_WEIGHTS.assassinThreatDamageWeight;
    if (threatDamageAtDest >= movedActor.currentHp && eliminatedOpponentId === null) {
      positioningScore -= 55;
    }

    return attackScore + positioningScore;
  }

  if (isRangedPieceEngagedInMelee(postActionPieces, movedActor, destination)) {
    positioningScore += AI_SCORE_WEIGHTS.elfMeleePenaltyAvoidance;
  }

  if (attackTargetId === null) {
    if (distanceBefore > movedActor.range && distanceAfter >= 2) {
      positioningScore += stepsCloser * 14;
    }
    if (distanceAfter >= 2 && distanceAfter <= movedActor.range) {
      positioningScore += 14;
    }
  }

  if (ownDwarves.length > 0) {
    let maxDwarfForward = -1;
    for (const dwarf of ownDwarves) {
      const dwarfForward = getForwardProgress(actingSide, dwarf.position.y);
      if (dwarfForward > maxDwarfForward) {
        maxDwarfForward = dwarfForward;
      }
    }
    if (forwardAfter > maxDwarfForward) {
      positioningScore -= 22;
    }
  }

  positioningScore += threatDamageAtDest * AI_SCORE_WEIGHTS.elfThreatDamageWeight;
  if (threatDamageAtDest >= movedActor.currentHp && eliminatedOpponentId === null) {
    positioningScore -= 70;
  }

  return attackScore + positioningScore;
}

export function chooseBestSideAiAction(
  state: BattleState,
  side: BattleSide,
  randomSource: () => number = Math.random
): AiCandidateAction | null {
  if (state.phase !== 'combat' || state.activeSide !== side) {
    return null;
  }

  const availablePieces = state.pieces.filter(
    (piece) =>
      piece.side === side &&
      piece.currentHp > 0 &&
      !isPieceBlockedByAntiSpam(state, piece)
  );

  const opponentSide = getOppositeSide(side);
  const threatGridsByOpponentId = buildThreatGridsByOpponentId(
    state.pieces,
    opponentSide
  );

  const candidates: AiCandidateAction[] = [];

  for (const actingPiece of availablePieces) {
    const reachableMovePositions = getReachableMovePositionsForBoard(
      state.pieces,
      actingPiece
    );
    const candidatePositions: GridPosition[] = [
      actingPiece.position,
      ...reachableMovePositions,
    ];

    for (const destination of candidatePositions) {
      const isStayingInPlace = isSamePosition(destination, actingPiece.position);
      const movedPiecesRaw = isStayingInPlace
        ? [...state.pieces]
        : state.pieces.map((piece) =>
            piece.id === actingPiece.id ? { ...piece, position: destination } : piece
          );
      const simulatedPieces = recalculatePiecesWithAuras(movedPiecesRaw);
      const simulatedActor = getPieceById(simulatedPieces, actingPiece.id);

      if (simulatedActor === null) {
        continue;
      }

      const targetsInRange = getAttackableTargetsFromPosition(
        simulatedPieces,
        simulatedActor,
        destination
      );

      if (!isStayingInPlace) {
        const moveOnlyScore = evaluateSideAiCandidate(
          state.pieces,
          threatGridsByOpponentId,
          side,
          actingPiece,
          destination,
          null
        );
        candidates.push({
          pieceId: actingPiece.id,
          targetPosition: destination,
          attackTargetId: null,
          score: moveOnlyScore,
        });
      }

      for (const target of targetsInRange) {
        const moveAndAttackScore = evaluateSideAiCandidate(
          state.pieces,
          threatGridsByOpponentId,
          side,
          actingPiece,
          destination,
          target.id
        );
        candidates.push({
          pieceId: actingPiece.id,
          targetPosition: destination,
          attackTargetId: target.id,
          score: moveAndAttackScore,
        });
      }
    }
  }

  if (candidates.length === 0) {
    return null;
  }

  let highestScore = Number.NEGATIVE_INFINITY;
  for (const candidate of candidates) {
    if (candidate.score > highestScore) {
      highestScore = candidate.score;
    }
  }

  const bestCandidates = candidates.filter((candidate) => candidate.score === highestScore);
  const randomIndex = Math.min(
    bestCandidates.length - 1,
    Math.max(0, Math.floor(randomSource() * bestCandidates.length))
  );

  return bestCandidates[randomIndex] ?? bestCandidates[0] ?? null;
}

export function chooseBestEnemyAiAction(
  state: BattleState,
  randomSource: () => number = Math.random
): AiCandidateAction | null {
  return chooseBestSideAiAction(state, 'enemy', randomSource);
}

export function chooseBestPlayerAiAction(
  state: BattleState,
  randomSource: () => number = Math.random
): AiCandidateAction | null {
  return chooseBestSideAiAction(state, 'player', randomSource);
}

export function executePlayerAiTurn(
  state: BattleState,
  randomSource: () => number = Math.random
): BattleState {
  if (state.phase !== 'combat' || state.activeSide !== 'player') {
    return state;
  }

  const chosenAction = chooseBestPlayerAiAction(state, randomSource);
  if (chosenAction === null) {
    return {
      ...state,
      activeSide: 'enemy',
      selectedPieceId: null,
      hasMovedThisTurn: false,
      currentTurnOriginPosition: null,
      statusMessage: `Tura ${state.turnNumber} (Wróg): gracz nie mógł wykonać ruchu.`,
    };
  }

  return applyPlayerTurnAction(
    state,
    chosenAction.pieceId,
    chosenAction.targetPosition,
    chosenAction.attackTargetId
  );
}

export function executeEnemyAiTurn(
  state: BattleState,
  randomSource: () => number = Math.random
): BattleState {
  if (state.phase !== 'combat' || state.activeSide !== 'enemy') {
    return state;
  }

  const chosenAction = chooseBestEnemyAiAction(state, randomSource);
  if (chosenAction === null) {
    const nextTurn = state.turnNumber + 1;
    return {
      ...state,
      activeSide: 'player',
      turnNumber: nextTurn,
      statusMessage: `Tura ${nextTurn} (Gracz): przeciwnik nie mógł wykonać ruchu.`,
    };
  }

  return applyEnemyTurnAction(
    state,
    chosenAction.pieceId,
    chosenAction.targetPosition,
    chosenAction.attackTargetId
  );
}
