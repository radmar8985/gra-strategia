import {
  applyEnemyTurnAction,
  applyPlayerTurnAction,
  getAttackableTargetsFromPosition,
  getEnemyHeroPiece,
  getManhattanDistance,
  getPieceById,
  getPlayerHeroPiece,
  getReachableMovePositionsForBoard,
  isPieceBlockedByAntiSpam,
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
  killPlayerUnit: 50,
  damagePlayerUnit: 25,
  stepCloserToEnemy: 10,
  threatToRegularAiPiece: -30,
  threatToAiHero: -120,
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

function getDistanceToNearestOpponent(
  position: GridPosition,
  opponentPieces: readonly BoardPiece[]
): number {
  if (opponentPieces.length === 0) {
    return 0;
  }

  let nearestDistance = Number.POSITIVE_INFINITY;
  for (const opponent of opponentPieces) {
    const distance = getManhattanDistance(position, opponent.position);
    if (distance < nearestDistance) {
      nearestDistance = distance;
    }
  }

  return nearestDistance;
}

function canPieceReachAndAttackPosition(
  boardPieces: readonly BoardPiece[],
  attackerPiece: BoardPiece,
  targetPosition: GridPosition
): boolean {
  const currentDistance = getManhattanDistance(attackerPiece.position, targetPosition);
  if (currentDistance <= attackerPiece.range) {
    return true;
  }

  if (currentDistance > attackerPiece.speed + attackerPiece.range) {
    return false;
  }

  const reachableTiles = getReachableMovePositionsForBoard(boardPieces, attackerPiece);
  return reachableTiles.some(
    (tile) => getManhattanDistance(tile, targetPosition) <= attackerPiece.range
  );
}

function countOpponentThreatsToPosition(
  boardPieces: readonly BoardPiece[],
  survivingOpponentPieces: readonly BoardPiece[],
  targetPosition: GridPosition
): number {
  let threatCount = 0;
  for (const opponentPiece of survivingOpponentPieces) {
    if (canPieceReachAndAttackPosition(boardPieces, opponentPiece, targetPosition)) {
      threatCount += 1;
    }
  }
  return threatCount;
}

function evaluateSideAiCandidate(
  preMovePieces: readonly BoardPiece[],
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
  let postActionPieces: BoardPiece[] = piecesAfterMove;

  if (attackTargetId !== null) {
    const targetPiece = getPieceById(piecesAfterMove, attackTargetId);
    if (targetPiece === null || targetPiece.side !== opponentSide) {
      return Number.NEGATIVE_INFINITY;
    }

    const willKillTarget = targetPiece.currentHp - movedActor.dmg <= 0;

    if (targetPiece.kind === 'hero') {
      if (willKillTarget) {
        attackScore += AI_SCORE_WEIGHTS.killPlayerHero;
        battleEndsImmediately = true;
      } else {
        attackScore += AI_SCORE_WEIGHTS.damagePlayerHero;
      }
    } else {
      if (
        ownHeroAfterMove !== null &&
        getManhattanDistance(targetPiece.position, ownHeroAfterMove.position) <=
          AI_SCORE_WEIGHTS.defendAiHeroMaxDistance
      ) {
        attackScore += AI_SCORE_WEIGHTS.defendAiHeroRadiusBonus;
      }

      attackScore += willKillTarget
        ? AI_SCORE_WEIGHTS.killPlayerUnit
        : AI_SCORE_WEIGHTS.damagePlayerUnit;
    }

    if (willKillTarget) {
      postActionPieces = recalculatePiecesWithAuras(
        piecesAfterMove.filter((piece) => piece.id !== targetPiece.id)
      );
    }
  }

  const preMoveOpponentPieces = preMovePieces.filter(
    (piece) => piece.side === opponentSide && piece.currentHp > 0
  );
  const distanceBefore = getDistanceToNearestOpponent(
    actingPiece.position,
    preMoveOpponentPieces
  );
  const distanceAfter = getDistanceToNearestOpponent(destination, preMoveOpponentPieces);
  const stepsCloser = Math.max(0, distanceBefore - distanceAfter);
  const approachScore = stepsCloser * AI_SCORE_WEIGHTS.stepCloserToEnemy;

  if (battleEndsImmediately) {
    return attackScore + approachScore;
  }

  const survivingOpponentPieces = postActionPieces.filter(
    (piece) => piece.side === opponentSide && piece.currentHp > 0
  );

  let threatScore = 0;
  if (movedActor.kind === 'hero') {
    const threatsToHero = countOpponentThreatsToPosition(
      postActionPieces,
      survivingOpponentPieces,
      destination
    );
    threatScore = threatsToHero * AI_SCORE_WEIGHTS.threatToAiHero;
  } else {
    const threatsToUnit = countOpponentThreatsToPosition(
      postActionPieces,
      survivingOpponentPieces,
      destination
    );
    const postActionOwnHero = getHeroPieceForSide(postActionPieces, actingSide);
    const threatsToOwnHero =
      postActionOwnHero !== null
        ? countOpponentThreatsToPosition(
            postActionPieces,
            survivingOpponentPieces,
            postActionOwnHero.position
          )
        : 0;

    threatScore =
      threatsToUnit * AI_SCORE_WEIGHTS.threatToRegularAiPiece +
      threatsToOwnHero * AI_SCORE_WEIGHTS.threatToAiHero;
  }

  return attackScore + approachScore + threatScore;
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
