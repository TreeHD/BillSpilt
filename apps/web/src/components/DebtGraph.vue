<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { Network } from 'vis-network/standalone';
import type { Edge as NetworkEdge, Node as NetworkNode } from 'vis-network/standalone';
import { formatMoney } from '@billspilt/shared';
import { useCurrentLedgerStore } from '@/stores/currentLedger';

type DebtEdge = { fromMember: string; toMember: string; amountInBookMinor: number };
const props = defineProps<{ edges: DebtEdge[]; bookCurrency: string }>();

const ledger = useCurrentLedgerStore();
const container = ref<HTMLElement | null>(null);
let network: Network | null = null;

const nodes = computed<NetworkNode[]>(() => {
  const ids = new Set<string>();
  for (const e of props.edges) {
    ids.add(e.fromMember);
    ids.add(e.toMember);
  }
  return [...ids].map((id) => ({
    id,
    label: ledger.memberById.get(id)?.displayName ?? '?',
    shape: 'dot',
    color: '#06C755',
    font: { color: '#111827', size: 14 },
  }));
});

const edges = computed<NetworkEdge[]>(() =>
  props.edges.map((e, i) => ({
    id: `${i}-${e.fromMember}-${e.toMember}`,
    from: e.fromMember,
    to: e.toMember,
    label: formatMoney(e.amountInBookMinor, props.bookCurrency),
    arrows: 'to',
    color: '#9CA3AF',
    font: { size: 12, color: '#374151', align: 'middle' },
    smooth: { enabled: true, type: 'curvedCW', roundness: 0.15 },
  })),
);

function render() {
  if (!container.value) return;
  network?.destroy();
  network = new Network(
    container.value,
    { nodes: nodes.value, edges: edges.value },
    {
      physics: { stabilization: { iterations: 80 }, barnesHut: { gravitationalConstant: -2000 } },
      interaction: { hover: true, dragView: true, zoomView: true },
      layout: { improvedLayout: true },
    },
  );
}

onMounted(render);
onUnmounted(() => network?.destroy());
watch([nodes, edges], render);
</script>

<template>
  <div ref="container" class="h-[420px] w-full rounded-2xl bg-white ring-1 ring-gray-100" />
</template>
