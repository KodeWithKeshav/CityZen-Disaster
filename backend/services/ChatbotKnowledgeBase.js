// CityZen Chatbot Knowledge Base
// Comprehensive information about app features, civic issues, and user guidance

const CIVIC_KNOWLEDGE_BASE = {
  app_features: {
    keywords: ['features', 'what can', 'how to use', 'navigate', 'app overview', 'main features'],
    responses: [
      {
        text: "**What you can do in CityZen**\n\n- **Report an issue** in three quick steps: photo, describe, confirm\n- **See issues near you** on the live map or in the feed\n- **Vote** on reports that affect you so they get fixed sooner\n- **Track your reports** and their status in *My Reports*\n- **Check the Transparency page** for how quickly issues are resolved\n\nYou can use the app in English, Hindi, Tamil, Telugu, Kannada and Malayalam.",
        confidence: 0.95,
        category: 'app_overview',
        suggestedActions: []
      }
    ]
  },

  submit_complaint: {
    keywords: ['submit', 'report', 'complaint', 'how to submit', 'file complaint', 'report issue', 'pothole', 'pot hole', 'road damage', 'road issue', 'broken road'],
    responses: [
      {
        text: "**How to report an issue**\n\n1. **Photo** - Take a clear photo. Our AI recognises the issue and suggests the category; just confirm it.\n2. **Describe** - Tap the mic and speak in any of the six languages. We write it down so you can check it.\n3. **Confirm** - Your location is taken from your device's GPS. Check the summary and tap **Send report**.\n\nIf the same issue was already reported within 40 m, you can add your vote instead.",
        confidence: 0.98,
        category: 'submission_guide',
        suggestedActions: []
      }
    ]
  },

  pothole_reporting: {
    keywords: ['pothole', 'pot hole', 'road hole', 'road damage', 'broken road', 'street damage', 'pavement damage'],
    responses: [
      {
        text: "**Reporting a pothole**\n\n1. Stand near the pothole and open **Report an issue**.\n2. Take a clear photo of the whole hole. The AI will suggest **Pothole**; confirm it.\n3. Say what's wrong, for example how big it is and who it affects.\n4. Check the location and send.\n\n**Tips**\n- Photograph it in daylight, from about a metre away\n- Mention nearby schools, hospitals or busy junctions\n- For potholes we also estimate the size and depth from your photo",
        confidence: 0.95,
        category: 'pothole_guide',
        suggestedActions: []
      }
    ]
  },

  civic_issues: {
    keywords: ['civic issues', 'categories', 'what can report', 'types of complaints', 'issue types'],
    responses: [
      {
        text: "**Issues you can report**\n\n- Pothole\n- Fallen tree\n- Garbage dumping\n- Stray cattle on the road\n- Fallen electric pole or wire\n- Structural damage (bridges, walls, pavements)\n- Waterlogging\n\nThe AI checks your photo against the category, so pick the one that matches what the photo shows.",
        confidence: 0.92,
        category: 'civic_categories',
        suggestedActions: []
      }
    ]
  },

  voting: {
    keywords: ['vote', 'voting', 'upvote', 'support', 'how voting works'],
    responses: [
      {
        text: "**How voting works**\n\n- Tap **vote** on any report that affects you\n- Each person and device can vote once per report\n- Votes raise a report's priority, alongside the photo, nearby facilities and how urgent the description is\n- Reporting an issue that already exists nearby adds your vote automatically",
        confidence: 0.9,
        category: 'voting_system',
        suggestedActions: []
      }
    ]
  },

  voice_input: {
    keywords: ['voice', 'speech', 'language', 'hindi', 'tamil', 'telugu', 'speak', 'microphone'],
    responses: [
      {
        text: "**Speaking your report**\n\n- Tap the mic and talk naturally; there's no need to pick a language\n- We detect the language automatically: English, Hindi, Tamil, Telugu, Kannada or Malayalam\n- The text appears so you can fix anything before continuing\n- Non-English reports also get an English translation for the officials\n\nIf it says it couldn't hear you, move closer to the microphone and try again.",
        confidence: 0.88,
        category: 'voice_features',
        suggestedActions: []
      }
    ]
  },

  location_privacy: {
    keywords: ['location', 'privacy', 'gps', 'tracking', 'address', 'safety'],
    responses: [
      {
        text: "**Location and privacy**\n\n- The location comes from your device's GPS, so reports are tied to the real spot\n- **Hide my exact location** (on by default) shows others only the nearby street\n- Location access must be allowed in your browser to send a report\n- VPNs and location-changing extensions are blocked to keep reports genuine",
        confidence: 0.94,
        category: 'location_privacy',
        suggestedActions: []
      }
    ]
  },

  image_validation: {
    keywords: ['photo', 'image', 'picture', 'camera', 'ai check', 'validation', 'rejected'],
    responses: [
      {
        text: "**How the photo check works**\n\n- Our AI looks at your photo and outlines the issue it finds\n- It suggests a category; you can confirm it or pick another\n- If the photo doesn't show the selected issue, you'll see what it found and can retake it\n\n**Photo tips:** good light, the whole issue in frame, taken from about a metre away.",
        confidence: 0.9,
        category: 'image_ai',
        suggestedActions: []
      }
    ]
  },

  map_features: {
    keywords: ['map', 'location view', 'see complaints', 'nearby issues', 'issues near me', 'markers'],
    responses: [
      {
        text: "**Seeing issues near you**\n\n1. Open the **Map**.\n2. Switch between **Heatmap** (where issues cluster) and **Pins** (each report).\n3. Filter by status or time.\n4. Tap a pin, then **Details**, to see the photo, priority and progress.",
        confidence: 0.9,
        category: 'map_guide',
        suggestedActions: []
      }
    ]
  },

  feed_features: {
    keywords: ['feed', 'scroll', 'posts', 'timeline', 'nearby'],
    responses: [
      {
        text: "**The Civic Feed**\n\n- A scrollable list of recent reports around you\n- Vote on the ones that affect you\n- Tap a report to see its photo, priority and status updates",
        confidence: 0.88,
        category: 'feed_guide',
        suggestedActions: []
      }
    ]
  },

  tracking: {
    keywords: ['track', 'status', 'my reports', 'progress', 'resolved', 'what happens after'],
    responses: [
      {
        text: "**After you report**\n\n1. Your report gets a **priority level** (Critical to Minimal).\n2. An official reviews it, assigns the right department and estimates the work.\n3. You can follow every status change in **My Reports**.\n4. Once it's fixed, you can rate the work, or reopen it if the problem is back.",
        confidence: 0.9,
        category: 'tracking_guide',
        suggestedActions: []
      }
    ]
  },

  priority: {
    keywords: ['priority', 'urgent level', 'how is priority', 'score', 'ranking'],
    responses: [
      {
        text: "**How priority is decided**\n\nEach report gets a score from four things:\n\n- **Photo evidence** (strongest signal)\n- **Nearby facilities** such as hospitals, schools and fire stations\n- **Urgency in the description**\n- **Community votes**\n\nThe score maps to five levels: **Critical, High, Medium, Low, Minimal**. Officials see why each report got its level.",
        confidence: 0.9,
        category: 'priority_guide',
        suggestedActions: []
      }
    ]
  },

  transparency: {
    keywords: ['transparency', 'government', 'municipal', 'authority', 'response time', 'resolution rate'],
    responses: [
      {
        text: "**Transparency dashboard**\n\nA public page showing how many issues were reported and resolved, the resolution rate, and the trend over the last nine months.",
        confidence: 0.88,
        category: 'transparency',
        suggestedActions: []
      }
    ]
  },

  troubleshooting: {
    keywords: ['problem', 'error', 'not working', 'bug', 'fix', 'troubleshoot', 'cannot submit', 'can\'t submit'],
    responses: [
      {
        text: "**Common fixes**\n\n- **Photo rejected** - retake it in good light with the whole issue visible\n- **\"Couldn't hear you\"** - move closer to the mic and speak again, or type\n- **Location blocked** - allow location access in your browser settings\n- **\"Turn off your VPN\"** - switch off any VPN, proxy or private relay, then tap *Check again*\n- **Still stuck?** Reload the page and try again",
        confidence: 0.88,
        category: 'troubleshooting',
        suggestedActions: []
      }
    ]
  },

  emergency: {
    keywords: ['emergency', 'urgent', 'fire', 'danger', 'critical', 'accident'],
    responses: [
      {
        text: "**In an emergency, call 112 first.**\n\nCityZen is for civic issues like potholes, fallen trees or poles and waterlogging, not emergency services.\n\nAfter you're safe, you can report the hazard here. Reports near hospitals, schools or with clear danger get a higher priority.",
        confidence: 0.92,
        category: 'emergency_guide',
        suggestedActions: []
      }
    ]
  }
};

// AI Response Matching Algorithm
class ChatbotKnowledgeMatcher {
  constructor() {
    this.knowledgeBase = CIVIC_KNOWLEDGE_BASE;
  }

  // Find best matching response for user query
  findBestMatch(userMessage, conversationHistory = []) {
    if (typeof userMessage !== 'string' || !userMessage.trim()) {
      return this.getGenericHelp('');
    }
    const message = userMessage.toLowerCase();
    let bestMatch = null;
    let highestScore = 0;

    // Check each knowledge category
    for (const [category, data] of Object.entries(this.knowledgeBase)) {
      const score = this.calculateMatchScore(message, data.keywords);
      
      if (score > highestScore) {
        highestScore = score;
        bestMatch = {
          category,
          ...data.responses[0], // Use first response for now
          matchScore: score
        };
      }
    }

    // If no good match found, return generic help
    if (highestScore < 0.3) {
      return this.getGenericHelp(message);
    }

    return bestMatch;
  }

  // Calculate similarity score between user message and keywords
  calculateMatchScore(message, keywords) {
    if (!message || !message.length || !Array.isArray(keywords)) {
      return 0;
    }
    let totalScore = 0;
    let matchCount = 0;

    keywords.forEach(keyword => {
      if (message.includes(keyword.toLowerCase())) {
        totalScore += keyword.length / message.length;
        matchCount++;
      }
    });

    // Boost score if multiple keywords match
    const matchBonus = matchCount > 1 ? 0.2 : 0;
    return Math.min(totalScore + matchBonus, 1.0);
  }

  // Generate generic help response
  getGenericHelp(message) {
    const safeMessage = typeof message === 'string' ? message : '';
    const isGreeting = /\b(hi|hello|hey|namaste)\b/i.test(safeMessage);

    if (isGreeting) {
      return {
        text: "**Hi! I'm the CityZen assistant.**\n\nI can help you:\n\n- Report a civic issue\n- Find and follow issues near you\n- Understand priority, voting and status updates\n\nWhat would you like to do?",
        confidence: 0.8,
        category: 'greeting',
        suggestedActions: []
      };
    }

    return {
      text: "I can help with reporting civic issues and using CityZen. Try asking how to report an issue, how to see issues near you, or what happens after you report.",
      confidence: 0.5,
      category: 'generic_help',
      suggestedActions: []
    };
  }

  // Get contextual follow-up suggestions
  getFollowUpSuggestions(category, userMessage) {
    const followUps = {
      app_overview: ["How do I report an issue?", "Show me issues near me", "How does voting work?"],
      greeting: ["How do I report an issue?", "Show me issues near me", "What happens after I report?"],
      generic_help: ["How do I report an issue?", "Show me issues near me"],
      submission_guide: ["What happens after I report?", "How is priority decided?", "Why was my photo rejected?"],
      pothole_guide: ["What happens after I report?", "How is priority decided?"],
      civic_categories: ["How do I report an issue?", "Why was my photo rejected?"],
      voting_system: ["How is priority decided?", "Show me issues near me"],
      map_guide: ["How does voting work?", "How do I report an issue?"],
      feed_guide: ["How does voting work?", "Show me issues near me"],
      tracking_guide: ["How is priority decided?", "Can I reopen a fixed issue?"],
      priority_guide: ["How does voting work?", "What happens after I report?"],
      troubleshooting: ["How do I report an issue?", "How does voice input work?"],
    };

    return followUps[category] || [];
  }
}

module.exports = { CIVIC_KNOWLEDGE_BASE, ChatbotKnowledgeMatcher };
