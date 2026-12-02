import { useState } from 'react';

export function SiteIcon({ url, iconUrl }: { url: string; iconUrl?: string }) {
    const [failedIcon, setFailedIcon] = useState<string>();
    const hostname = new URL(url).hostname.replace(/^www\./, '');
    return (
        <span className="site-icon" aria-hidden="true">
            {iconUrl && failedIcon !== iconUrl ? (
                <img
                    src={iconUrl}
                    alt=""
                    width={18}
                    height={18}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    draggable={false}
                    onError={() => setFailedIcon(iconUrl)}
                />
            ) : (
                hostname[0]?.toUpperCase()
            )}
        </span>
    );
}
