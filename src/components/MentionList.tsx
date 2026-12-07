import React, { forwardRef, useEffect, useImperativeHandle, useState } from 'react';

const MentionList = forwardRef((props: any, ref) => {
  const [selectedIndex, setSelectedIndex] = useState(0);

  const selectItem = (index: number) => {
    const item = props.items[index];
    if (item) {
      props.command({ id: item.id, label: item.name });
    }
  };

  const upHandler = () => {
    setSelectedIndex((selectedIndex + props.items.length - 1) % props.items.length);
  };

  const downHandler = () => {
    setSelectedIndex((selectedIndex + 1) % props.items.length);
  };

  const enterHandler = () => {
    selectItem(selectedIndex);
  };

  useEffect(() => setSelectedIndex(0), [props.items]);

  useImperativeHandle(ref, () => ({
    onKeyDown: ({ event }: any) => {
      if (event.key === 'ArrowUp') {
        upHandler();
        return true;
      }

      if (event.key === 'ArrowDown') {
        downHandler();
        return true;
      }

      if (event.key === 'Enter' || event.key === 'Tab') {
        enterHandler();
        return true;
      }

      return false;
    },
  }));

  return (
    <div style={{ 
      background: 'rgba(20, 22, 33, 0.95)', 
      backdropFilter: 'blur(12px)',
      WebkitBackdropFilter: 'blur(12px)',
      border: '1px solid rgba(255, 255, 255, 0.08)', 
      borderRadius: '0.5rem', 
      overflow: 'hidden', 
      boxShadow: '0 10px 25px rgba(0, 0, 0, 0.5)', 
      color: '#ffffff' 
    }}>
      {props.items.length ? (
        props.items.map((item: any, index: number) => (
          <button
            key={index}
            onClick={() => selectItem(index)}
            style={{ 
              display: 'block', 
              width: '100%', 
              textAlign: 'left', 
              padding: '8px 12px', 
              background: index === selectedIndex ? 'rgba(249, 115, 22, 0.15)' : 'transparent', 
              border: 'none', 
              borderLeft: index === selectedIndex ? '2px solid #f97316' : '2px solid transparent',
              paddingLeft: index === selectedIndex ? '10px' : '12px',
              color: index === selectedIndex ? '#f97316' : '#e2e8f0',
              cursor: 'pointer',
              transition: 'all 0.15s ease',
              fontFamily: 'inherit',
              fontSize: '0.85rem',
              fontWeight: 600
            }}
          >
             {item.name}
          </button>
        ))
      ) : (
        <div style={{ padding: '8px 12px', color: '#94a3b8' }}>No member found</div>
      )}
    </div>
  );
});

MentionList.displayName = "MentionList";

export default MentionList;
