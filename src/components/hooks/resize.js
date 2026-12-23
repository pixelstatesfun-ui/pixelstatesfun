/*
 * can be used in react components
 * to trigger on window / visualViewport resize and orientation change
 */

import { useState, useEffect } from 'preact/hooks';
import { getViewportSize } from '../../utils/browserCompat.js';

function useWindowSize() {
  const [windowSize, setWindowSize] = useState(() => getViewportSize());

  useEffect(() => {
    function handleResize() {
      const next = getViewportSize();
      setWindowSize((prev) => (
        prev.width === next.width && prev.height === next.height
          ? prev
          : next
      ));
    }

    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);
    window.visualViewport?.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
      window.visualViewport?.removeEventListener('resize', handleResize);
    };
  }, []);

  return windowSize;
}

export default useWindowSize;
