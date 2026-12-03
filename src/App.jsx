import Header from './components/Header';
import Hero from './components/Hero';
import About from './components/About';
import Publications from './components/Publications';
import Experience from './components/Experience';
import Footer from './components/Footer';
import './App.css';
import "./css/Typography.css";
import News from "./components/News.jsx";
import Projects from "./components/Projects.jsx";
import AcademicBackground from "./components/AcademicBackground.jsx";
import CodeRain from "./components/CodeRain.jsx";
import GitHubActivity from "./components/GitHubActivity.jsx";
import "./css/Dark.css";
import { useEffect } from "react";

// Sections render after the browser's own #anchor jump, so links such as
// /#publications (and the redirects from the old site's URLs) would land at the top.
// Scroll to the anchor once rendered, with the same header offset as the nav.
function useInitialHashScroll() {
    useEffect(() => {
        const id = decodeURIComponent(window.location.hash.slice(1));
        if (!id) return;
        const go = () => {
            const target = document.getElementById(id);
            if (target) window.scrollTo({ top: target.getBoundingClientRect().top + window.scrollY - 70 });
        };
        requestAnimationFrame(go);
        if (document.readyState !== "complete") window.addEventListener("load", go, { once: true });
        return () => window.removeEventListener("load", go);
    }, []);
}

function App() {
    useInitialHashScroll();
    return (
        <div className="App">
            <CodeRain />
            <Header />
            <div className="main-layout">
                <div className="left-hero">
                    <Hero />
                </div>
                <div className="right-content">
                    <div className="content-shell">
                        <About />
                        <GitHubActivity />
                        <News />
                        <Publications />
                        <Experience />
                        <AcademicBackground />
                        <Projects />
                    </div>
                </div>
            </div>
            <Footer />
        </div>
    );
}

export default App;
