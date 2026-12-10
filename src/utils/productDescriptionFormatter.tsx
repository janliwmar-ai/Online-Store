import React from 'react';

export interface FormattedDescriptionBlock {
  type: 'paragraph' | 'heading' | 'bullet_list' | 'numbered_list' | 'section_title';
  content: string | string[];
}

export function parseProductDescription(rawText: string): FormattedDescriptionBlock[] {
  if (!rawText || !rawText.trim()) return [];
  const lines = rawText.split(/\r?\n/);
  const blocks: FormattedDescriptionBlock[] = [];
  let currentBullets: string[] = [];
  let currentNumbered: string[] = [];

  const flushLists = () => {
    if (currentBullets.length > 0) {
      blocks.push({ type: 'bullet_list', content: [...currentBullets] });
      currentBullets = [];
    }
    if (currentNumbered.length > 0) {
      blocks.push({ type: 'numbered_list', content: [...currentNumbered] });
      currentNumbered = [];
    }
  };

  for (let line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      flushLists();
      continue;
    }

    if (
      trimmed.startsWith('###') ||
      trimmed.startsWith('##') ||
      trimmed.startsWith('#') ||
      (trimmed.endsWith(':') && trimmed.length < 50 && !trimmed.startsWith('-') && !trimmed.startsWith('•') && !trimmed.startsWith('*'))
    ) {
      flushLists();
      const cleanTitle = trimmed.replace(/^#+\s*/, '').replace(/:$/, '');
      blocks.push({ type: 'section_title', content: cleanTitle });
      continue;
    }

    if (trimmed.startsWith('- ') || trimmed.startsWith('* ') || trimmed.startsWith('• ')) {
      const bulletText = trimmed.replace(/^[-*•]\s+/, '');
      currentBullets.push(bulletText);
      continue;
    }

    if (/^\d+[\.\)]\s+/.test(trimmed)) {
      const numText = trimmed.replace(/^\d+[\.\)]\s+/, '');
      currentNumbered.push(numText);
      continue;
    }

    flushLists();
    blocks.push({ type: 'paragraph', content: trimmed });
  }

  flushLists();
  return blocks;
}

export function renderFormattedDescription(rawText: string, className: string = 'text-xs text-neutral-600 space-y-2.5') {
  const blocks = parseProductDescription(rawText);
  if (blocks.length === 0) return <p className={className}>No description provided.</p>;

  return (
    <div className={className}>
      {blocks.map((block, idx) => {
        if (block.type === 'section_title') {
          return (
            <h4 key={idx} className="font-bold text-neutral-900 text-xs sm:text-sm pt-2.5 pb-1 border-b border-neutral-100 flex items-center gap-1.5">
              <span className="w-1.5 h-3.5 bg-[#0B4F47] rounded-full inline-block"></span>
              <span>{block.content as string}</span>
            </h4>
          );
        }
        if (block.type === 'bullet_list') {
          const items = block.content as string[];
          return (
            <ul key={idx} className="list-disc list-inside space-y-1 pl-1 text-neutral-700">
              {items.map((item, i) => (
                <li key={i} className="leading-relaxed">
                  <span className="text-neutral-800">{item}</span>
                </li>
              ))}
            </ul>
          );
        }
        if (block.type === 'numbered_list') {
          const items = block.content as string[];
          return (
            <ol key={idx} className="list-decimal list-inside space-y-1 pl-1 text-neutral-700">
              {items.map((item, i) => (
                <li key={i} className="leading-relaxed">
                  <span className="text-neutral-800">{item}</span>
                </li>
              ))}
            </ol>
          );
        }
        return (
          <p key={idx} className="leading-relaxed text-neutral-600">
            {block.content as string}
          </p>
        );
      })}
    </div>
  );
}
