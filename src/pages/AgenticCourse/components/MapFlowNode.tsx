import { memo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';

export interface MapFlowNodeData {
  label: string;
  description: string;
  level: 0 | 1 | 2;
  articleStatus?: string;
  childMapStatus?: string;
  isRoot?: boolean;
}

const levelStyles: Record<0 | 1 | 2, { bg: string; border: string; hoverBorder: string; fontSize: string; padding: string }> = {
  0: { bg: 'bg-white', border: 'border-[#F9C8CB]', hoverBorder: 'hover:border-[#D01722]', fontSize: 'text-[48px]', padding: 'px-16 py-5' },
  1: { bg: 'bg-white', border: 'border-[#D6E1FF]', hoverBorder: 'hover:border-[#3B82F6]', fontSize: 'text-[40px]', padding: 'px-12 py-4' },
  2: { bg: 'bg-gray-50', border: 'border-gray-300', hoverBorder: 'hover:border-gray-500', fontSize: 'text-[36px]', padding: 'px-10 py-3' },
};

function StatusDot({ status, type }: { status: string; type: 'article' | 'childMap' }) {
  if (type === 'article') {
    if (status === 'READY') return <span className="flex items-center gap-1 text-[20px] text-green-600"><span className="inline-block w-1.5 h-1.5 rounded-full bg-green-500" /> article</span>;
    if (status === 'GENERATING') return <span className="flex items-center gap-1 text-[20px] text-yellow-600"><span className="inline-block w-1.5 h-1.5 rounded-full bg-yellow-400 animate-pulse" /> article</span>;
    return <span className="flex items-center gap-1 text-[20px] text-gray-400"><span className="inline-block w-1.5 h-1.5 rounded-full border border-gray-300" /> article</span>;
  }
  // childMap
  if (status === 'READY') return <span className="flex items-center gap-1 text-[20px] text-blue-600">&#9654; child map</span>;
  if (status === 'GENERATING') return <span className="flex items-center gap-1 text-[20px] text-yellow-600 animate-pulse">&#9654; generating</span>;
  return <span className="flex items-center gap-1 text-[20px] text-gray-400">&#9655; child map</span>;
}

const MapFlowNode = ({ data }: NodeProps) => {
  const d = data as unknown as MapFlowNodeData;
  const style = levelStyles[d.level];
  const showStatusBar = !d.isRoot && (d.articleStatus || d.childMapStatus);

  return (
    <div className={`rounded-lg border-[1.5px] ${style.border} ${style.bg} ${style.hoverBorder} shadow-sm transition-colors cursor-pointer min-w-[80px] w-max`}>
      {/* Handles on all 4 sides for dynamic edge routing */}
      <Handle id="top" type="source" position={Position.Top} className="!bg-transparent !border-none !w-0 !h-0" />
      <Handle id="top" type="target" position={Position.Top} className="!bg-transparent !border-none !w-0 !h-0" />
      <Handle id="right" type="source" position={Position.Right} className="!bg-transparent !border-none !w-0 !h-0" />
      <Handle id="right" type="target" position={Position.Right} className="!bg-transparent !border-none !w-0 !h-0" />
      <Handle id="bottom" type="source" position={Position.Bottom} className="!bg-transparent !border-none !w-0 !h-0" />
      <Handle id="bottom" type="target" position={Position.Bottom} className="!bg-transparent !border-none !w-0 !h-0" />
      <Handle id="left" type="source" position={Position.Left} className="!bg-transparent !border-none !w-0 !h-0" />
      <Handle id="left" type="target" position={Position.Left} className="!bg-transparent !border-none !w-0 !h-0" />

      <div className={`${style.padding} ${style.fontSize} font-medium text-gray-900 text-center leading-snug whitespace-nowrap`}>
        {d.label}
      </div>

      {showStatusBar && (
        <div className="flex items-center justify-center gap-3 border-t border-gray-200 px-2 py-1 bg-gray-50/50 rounded-b-lg">
          <StatusDot status={d.articleStatus || 'EMPTY'} type="article" />
          <StatusDot status={d.childMapStatus || 'EMPTY'} type="childMap" />
        </div>
      )}
    </div>
  );
};

export default memo(MapFlowNode);
