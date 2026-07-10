/**
 * ============================================================
 *  主脚本 - 滚动翻页画廊
 * ============================================================
 *
 *  你需要修改的内容全部在下方「配置区」中，按 ★ 标记找到对应位置
 *  除配置区外，其他代码一般不需要修改
 *
 * ============================================================
 */

(function () {

    /* ==========================================================
       ★ 配置区 —— 从这里开始改
       ==========================================================

       1. images 数组：定义所有要展示的图片
          - url     : 图片路径（相对路径或绝对 URL）
          - caption : 图片对应的标题文字

          示例：
            { url: 'img/product-1.jpg', caption: '产品外观' }
            { url: 'img/product-2.jpg', caption: '核心功能' }

       2. totalImages：自动从 images 数组长度读取，无需手动改

       3. 如需调整滚动灵敏度、动画时长等，见下方「参数区」注释

       ========================================================== */

    const images = [
        { url: 'https://picsum.photos/1920/1080?random=101', caption: '特性一：极简设计' },
        { url: 'https://picsum.photos/1920/1080?random=102', caption: '特性二：强劲性能' },
        { url: 'https://picsum.photos/1920/1080?random=103', caption: '特性三：智能体验' },
        { url: 'https://picsum.photos/1920/1080?random=104', caption: '特性四：安全可靠' },
        { url: 'https://picsum.photos/1920/1080?random=105', caption: '特性五：全球服务' },
    ];

    /* ★ 可扩展：想增加更多图片？按下面格式继续加即可
    { url: 'img/product-6.jpg', caption: '特性六：...' },
    { url: 'img/product-7.jpg', caption: '特性七：...' },
    */

    /* ==========================================================
       ★ 参数区 —— 按需调整
       ==========================================================

       fadeDuration : 图片切换时的淡入淡出时长（毫秒）
                      当前 300 = 0.3 秒，可改为 500、800 等

       scrollLockTime : 滚动防抖间隔（毫秒）
                        防止一次滚轮触发多次切换
                        当前 800ms，可改大/改小

       ========================================================== */
    const fadeDuration = 300;     // ★ 淡入淡出时长（ms）
    const scrollLockTime = 800;  // ★ 滚动防抖间隔（ms）

    /* ==========================================================
       以下为内部逻辑，一般不需要修改
       ========================================================== */
    const totalImages = images.length;

    // DOM 元素引用
    const imgElement    = document.getElementById('dynamicImage');
    const captionElement = document.getElementById('imageCaption');
    const progressFill  = document.getElementById('progressFill');
    const imageCounter  = document.getElementById('imageCounter');
    const galleryHint   = document.getElementById('galleryHint');
    const galleryWrapper = document.querySelector('.gallery-wrapper');

    // 状态变量
    let currentIndex = 0;

    /* ==========================================================
       函数：预加载所有图片
       ==========================================================
       作用：提前加载图片到浏览器缓存，切换时无等待
       无需修改
       ========================================================== */
    function preloadImages() {
        images.forEach(function (img) {
            var image = new Image();
            image.src = img.url;
        });
    }

    /* ==========================================================
       ★ 函数：切换图片
       ==========================================================
       调用方式：updateImage(索引号)
       例如：updateImage(0) → 显示第一张图

       如需修改切换动画效果，看下方注释的 ★ 标记位置
       ========================================================== */
    function updateImage(index) {
        // 索引未变则不重复执行
        if (index === currentIndex) return;
        if (index < 0 || index >= totalImages) return;

        currentIndex = index;

        // ★ 淡出阶段 —— 可调整 opacity 和 transform 效果
        imgElement.style.opacity = '0';
        imgElement.style.transform = 'scale(1.02)';

        // 延时后更换图片并淡入
        setTimeout(function () {
            imgElement.src = images[index].url;
            captionElement.textContent = images[index].caption;

            // ★ 淡入阶段 —— 可调整 opacity 和 transform 效果
            imgElement.style.opacity = '1';
            imgElement.style.transform = 'scale(1)';

            // 更新进度条和计数器
            updateProgressUI(index);
        }, fadeDuration);
    }

    /* ==========================================================
       函数：更新进度条和计数器
       ==========================================================
       根据当前图片索引，更新底部进度条宽度和"X / N"文字
       无需修改
       ========================================================== */
    function updateProgressUI(index) {
        var progress = (index / (totalImages - 1)) * 100;
        progressFill.style.width = progress + '%';
        imageCounter.textContent = (index + 1) + ' / ' + totalImages;
    }

    /* ==========================================================
       ★ 核心函数：根据滚动位置计算当前应显示第几张图
       ==========================================================
       原理：
       1. 获取 .gallery-wrapper 距离视口顶部的距离
       2. 计算总共可滚动距离 = wrapper高度 - 视口高度
       3. 进度 = 已滚动距离 / 总可滚动距离 （范围 0 ~ 1）
       4. 图片索引 = 进度 × 图片总数（取整）

       一般不需要修改，除非你想改变滚动映射逻辑
       ========================================================== */
    function calculateIndexFromScroll() {
        var wrapperRect = galleryWrapper.getBoundingClientRect();
        var windowHeight = window.innerHeight;
        var wrapperHeight = wrapperRect.height;

        // 可滚动的总距离
        var scrollableDistance = wrapperHeight - windowHeight;
        if (scrollableDistance <= 0) return 0;

        // 已滚动的距离
        var scrolled = Math.max(0, Math.min(scrollableDistance, -wrapperRect.top));

        // 进度 0 ~ 1
        var progress = scrolled / scrollableDistance;
        if (progress < 0) progress = 0;
        if (progress > 1) progress = 1;

        // 映射为图片索引
        var index = Math.floor(progress * totalImages);

        return Math.max(0, Math.min(totalImages - 1, index));
    }

    /* ==========================================================
       滚动事件处理
       ==========================================================
       使用 requestAnimationFrame 做节流，保证流畅
       无需修改
       ========================================================== */
    var ticking = false;

    function handleScroll() {
        if (!ticking) {
            window.requestAnimationFrame(function () {
                var targetIndex = calculateIndexFromScroll();

                if (targetIndex !== currentIndex) {
                    updateImage(targetIndex);
                }

                // 滚动到接近末尾时淡出提示文字
                var wrapperRect = galleryWrapper.getBoundingClientRect();
                var progress = Math.max(
                    0,
                    Math.min(1, -wrapperRect.top / (wrapperRect.height - window.innerHeight))
                );

                if (progress > 0.9) {
                    galleryHint.style.opacity = '0';
                } else {
                    galleryHint.style.opacity = '0.7';
                }

                ticking = false;
            });
            ticking = true;
        }
    }

    /* ==========================================================
       初始化
       ==========================================================
       1. 预加载图片
       2. 设置初始图片和 UI
       3. 绑定滚动事件
       无需修改
       ========================================================== */
    function init() {
        preloadImages();
        updateProgressUI(0);

        imgElement.src = images[0].url;
        captionElement.textContent = images[0].caption;

        window.addEventListener('scroll', handleScroll, { passive: true });

        // 初始执行一次
        setTimeout(function () {
            handleScroll();
        }, 50);
    }

    init();
// 
//     /* ==========================================================
    /* ==========================================================
       欢迎页切出幕布动画
       ==========================================================
       逻辑：
       ① 第一次向下滚动 → 阻止页面滚动，白色幕布从底部升起
       ② 幕布覆盖全屏后继续上升，同步渐变消散（上淡中浓下淡）
       ③ 幕布背后同步滚动到 gallery
       ④ 中途任何滚动 → 停止动画，直接跳转 gallery
       ========================================================== */
    // 确保 curtain 元素存在（HTML 可能未加载或被缓存）
    var curtain = document.getElementById('curtain');
    if (!curtain) {
        curtain = document.createElement('div');
        curtain.id = 'curtain';
        document.body.appendChild(curtain);
    }
    // 确保 curtain 样式存在（CSS 可能未加载或被缓存）
    if (!document.getElementById('curtain-style')) {
        var cs = document.createElement('style');
        cs.id = 'curtain-style';
        cs.textContent = '#curtain{position:fixed;left:0;top:0;width:100vw;height:100vh;background:#fff;z-index:999999;pointer-events:none;display:none;will-change:transform;}';
        document.head.appendChild(cs);
    }
    var CState = 'idle'; // idle | animating | done
    var curtainTimer = null;
    var _internalScroll = false; // 防止程序 scrollTo 误触发 abort

    function isHeroInView() {
        var h = document.querySelector('.hero');
        var r = h.getBoundingClientRect();
        return r.top < 100 && r.bottom > 0;
    }

    function fastJumpToGallery() {
        // 先跳转，再解锁滚动
        var g = document.querySelector('.gallery-wrapper');
        if (g) {
            window.scrollTo({ top: g.offsetTop });
        }

        // 恢复滚动（解锁）
        document.documentElement.style.overflow = '';
        document.documentElement.style.height = '';
        document.body.style.overflow = '';
        document.body.style.height = '';
        _wheelLocked = false;
    }

    function abortCurtain() {
        if (!curtain) return;
        if (CState !== 'animating') return;
        CState = 'done';
        if (curtainTimer) clearTimeout(curtainTimer);
        curtainTimer = null;
        curtain.style.display = 'none';
        curtain.style.opacity = '1';
        curtain.style.transform = '';
        curtain.style.transition = 'none';
        curtain.style.background = '#ffffff';
        fastJumpToGallery();
    }

    function completeCurtain() {
        if (CState !== 'animating') return;
        CState = 'done';
        curtainTimer = null;
        curtain.style.display = 'none';
        curtain.style.opacity = '1';
        curtain.style.transform = '';
        curtain.style.transition = 'none';
        curtain.style.background = '#ffffff';
        fastJumpToGallery();
    }

    function startCurtain() {
        if (!curtain) return;
        if (CState !== 'idle') return;
        CState = 'animating';

        // Phase 1: 白色从底部升起覆盖全屏
        curtain.style.display = 'block';
        curtain.style.transition = 'none';
        curtain.style.transform = 'translateY(100vh)';
        curtain.style.background = '#ffffff';
        curtain.style.opacity = '1';
        requestAnimationFrame(function () {
            curtain.style.transition = 'transform 1.5s cubic-bezier(0.4, 0, 0.2, 1)';
            curtain.style.transform = 'translateY(0)';
        });

        // Phase 2: 升起完成后，解锁并跳到 gallery，白幕淡出
        curtainTimer = setTimeout(function () {
            // 先解锁才能滚动
            document.documentElement.style.overflow = '';
            document.documentElement.style.height = '';
            document.body.style.overflow = '';
            document.body.style.height = '';
            _wheelLocked = false;
            // 滚动到 gallery（此时已解锁，白色仍覆盖全屏）
            var g = document.querySelector('.gallery-wrapper');
            if (g) {
                window.scrollTo({ top: g.offsetTop });
            }
            // 白幕整体淡出，露出 gallery
            curtain.style.transition = 'opacity 1.5s ease-out';
            curtain.style.opacity = '0';
        }, 1500);

        // 完成
        curtainTimer = setTimeout(completeCurtain, 3500);
    }

    // 监听 wheel 事件：在 hero 区域向下滚动 → 立即锁死 + 启动幕布
    // 注意：必须在 overflow:hidden 之前设置 passive:false，否则 Chrome 仍会滚动
    var _wheelLocked = false;
    window.addEventListener('wheel', function (e) {
        if (CState !== 'idle') return;
        if (e.deltaY > 0 && isHeroInView()) {
            // 立即锁死滚动（在动画开始之前）
            if (!_wheelLocked) {
                _wheelLocked = true;
                document.documentElement.style.overflow = 'hidden';
                document.documentElement.style.height = '100%';
                document.body.style.overflow = 'hidden';
                document.body.style.height = '100%';
                window._savedScrollY = window.scrollY;
                window.scrollTo(0, 0); // 立即归零，防止惯性滚动
            }
            startCurtain();
        }
    }, { passive: true });

    // 移动端：向下滑动 → 锁死页面 + 启动幕布（只触发一次）
    var touchStartY = 0;
    window.addEventListener('touchstart', function (e) {
        touchStartY = e.touches[0].clientY;
    }, { passive: true });
    window.addEventListener('touchmove', function (e) {
        if (CState !== 'idle') return;
        var dy = touchStartY - e.touches[0].clientY;
        if (dy > 20 && isHeroInView()) {
            e.preventDefault();
            window._savedScrollY = window.scrollY;
            startCurtain();
        }
    }, { passive: false });

    // scroll 事件：动画期间若有滚动（overflow hidden 失效时）则中止
    window.addEventListener('scroll', function () {
        if (CState === 'animating' && !_internalScroll) {
            abortCurtain();
        }
    }, { passive: true });

})();
