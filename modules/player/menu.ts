import { useParams, useSearchParams } from 'react-router-dom';
import { useRef } from 'react';

/** 首次渲染时捕获菜单返回标记，避免播放页重写地址后丢失。 */
export function useReturningVideo() {
    const {videoId} = useParams();
    const [params] = useSearchParams();
    return useRef(params.get('sideBarAnimation') === 'false' ? videoId : undefined);
}
