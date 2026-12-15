import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { AGENT_ROLE_BY_KEY, AgentRole, AgentStatus } from '@clb/shared';
import { useOfficeStore } from '../../stores/officeStore';
import { transientPositionStore } from '../../stores/transientPositionStore';
import { PALETTE } from '../../config/officeTheme';

export function ConnectionLines() {
  const showConnectionLines = useOfficeStore((s) => s.showConnectionLines);
  const agentIds = useOfficeStore((s) => s.agentIds);
  const agentsById = useOfficeStore((s) => s.agentsById);
  const handoffEffects = useOfficeStore((s) => s.handoffEffects);
  const activeBubbles = useOfficeStore((s) => s.activeBubbles);

  const packetRef = useRef<THREE.Mesh>(null);

  const director = useMemo(
    () =>
      agentIds
        .map((id) => agentsById[id])
        .find((a) => a && a.role === AgentRole.DIRECTOR),
    [agentIds, agentsById],
  );

  const staticLines = useMemo(() => {
    if (!director) return [];
    const dirPos = AGENT_ROLE_BY_KEY[director.role].deskPosition;
    const from = new THREE.Vector3(dirPos.x, 2.7, dirPos.z);

    return agentIds
      .map((id) => agentsById[id])
      .filter((ag): ag is NonNullable<typeof ag> => Boolean(ag && ag.id !== director.id))
      .map((ag) => {
        const p = AGENT_ROLE_BY_KEY[ag.role].deskPosition;
        const to = new THREE.Vector3(p.x, 2.7, p.z);
        const mid = from.clone().add(to).multiplyScalar(0.5);
        mid.y += 2.2;
        const curve = new THREE.QuadraticBezierCurve3(from, mid, to);
        const geometry = new THREE.BufferGeometry().setFromPoints(curve.getPoints(28));
        const active =
          ag.status === AgentStatus.BUSY || Boolean(activeBubbles[ag.id]);
        const material = new THREE.LineBasicMaterial({
          color: active ? PALETTE.plantGreen : PALETTE.seaBlue,
          transparent: true,
          opacity: active ? 0.42 : 0.16,
        });
        const lineObj = new THREE.Line(geometry, material);
        return { agentId: ag.id, lineObj, geometry, material };
      });
    // Chỉ trạng thái bận/bong bóng làm đổi màu đường. Object agent đổi mỗi gói vị trí
    // nên không đưa agentsById vào deps, tránh tạo lại geometry liên tục khi đi bộ.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    director?.id,
    agentIds,
    agentIds.map((id) => agentsById[id]?.status).join(','),
    agentIds.map((id) => Boolean(activeBubbles[id])).join(','),
  ]);

  useEffect(
    () => () => {
      staticLines.forEach((l) => {
        l.geometry.dispose();
        l.material.dispose();
      });
    },
    [staticLines],
  );

  const activeHandoff = useMemo(() => {
    const targetEntry = Object.values(handoffEffects).find(
      (e) => e.kind === 'target' && e.toAgentId,
    );
    if (!targetEntry || !targetEntry.toAgentId) return null;

    const fromAgent = agentsById[targetEntry.fromAgentId];
    const toAgent = agentsById[targetEntry.toAgentId];
    if (!fromAgent || !toAgent) return null;

    const pFrom = transientPositionStore.getCurrentOrFallback(
      fromAgent.id,
      fromAgent.position,
    );
    const pTo = transientPositionStore.getCurrentOrFallback(
      toAgent.id,
      toAgent.position,
    );

    const vFrom = new THREE.Vector3(pFrom.x, 2.8, pFrom.z);
    const vTo = new THREE.Vector3(pTo.x, 2.8, pTo.z);
    const mid = vFrom.clone().add(vTo).multiplyScalar(0.5);
    mid.y += 3.2;

    const curve = new THREE.QuadraticBezierCurve3(vFrom, mid, vTo);
    const geometry = new THREE.BufferGeometry().setFromPoints(curve.getPoints(36));
    const material = new THREE.LineBasicMaterial({
      color: PALETTE.seaBlue,
      transparent: true,
      opacity: 0.55,
    });
    const lineObj = new THREE.Line(geometry, material);
    return { curve, lineObj, geometry, material };
  }, [agentsById, handoffEffects]);

  useEffect(
    () => () => {
      if (activeHandoff) {
        activeHandoff.geometry.dispose();
        activeHandoff.material.dispose();
      }
    },
    [activeHandoff],
  );

  useFrame(({ clock }) => {
    if (packetRef.current && activeHandoff) {
      const u = (clock.getElapsedTime() * 0.75) % 1;
      packetRef.current.position.copy(activeHandoff.curve.getPoint(u));
    }
  });

  return (
    <group>
      {showConnectionLines &&
        staticLines.map((l) => <primitive key={l.agentId} object={l.lineObj} />)}

      {activeHandoff && (
        <group>
          <primitive object={activeHandoff.lineObj} />
          <mesh ref={packetRef}>
            <sphereGeometry args={[0.24, 10, 10]} />
            <meshBasicMaterial color={PALETTE.aqua} />
          </mesh>
        </group>
      )}
    </group>
  );
}
